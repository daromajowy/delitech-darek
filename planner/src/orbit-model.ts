import { actionProblem, type Command, type Simulation } from './behavior';
import type { Binding, Circuit, Point, Project, Room } from './model';
import { panelKeyZones, type KeyZone } from './panel-artwork';
import { isLsTouch, touchBindingIcon, touchPages } from './touch-pages';

export interface OrbitSource {
  id: string;
  code: string;
  place: string;
  key: string;
  gesture: string;
  slotIndex?: number;
  slotCount?: number;
  touch: boolean;
  zones?: KeyZone[];
}

export interface OrbitOption {
  id: string;
  kind: 'scene' | 'key';
  title: string;
  detail: string;
  icon: string;
  command: Command;
  pointId?: string;
  bindingId?: string;
  hold?: boolean;
  source?: OrbitSource;
}

export interface OrbitModel {
  kind: 'scene' | 'key';
  title: string;
  via: string | null;
  icon: string;
  inputs: OrbitSource[];
  rooms: { name: string; icon: string; effects: { label: string; value: string; icon: string }[] }[];
}

const startScene = 'Uruchom scenę';

function roomName(project: Project, room: Room) {
  const repeated = project.rooms.some(other => other !== room && other.name === room.name);
  return repeated && room.floor ? `${room.name} (${room.floor})` : room.name;
}

function roomIcon(name: string) {
  if (/salon/i.test(name)) return 'Sofa';
  if (/kuchni/i.test(name)) return 'CookingPot';
  if (/łazien/i.test(name)) return 'Bath';
  if (/sypial/i.test(name)) return 'Moon';
  return 'DoorOpen';
}

function sourceSlot(point: Point, binding: Binding, index: number) {
  if (!isLsTouch(point)) {
    const zones = point.photoId ? [] : panelKeyZones(point);
    return { key: `Klawisz ${index + 1}`, slotIndex: index, slotCount: point.bindings.length,
      touch: false, zones: zones.length ? zones : undefined };
  }
  const positions = touchPages(point).flatMap((page, pageIndex) => page.bindingIds.flatMap((id, slot) =>
    id === binding.id ? [{ label: `${page.name || `Strona ${pageIndex + 1}`} · pole ${slot + 1}`, slot, count: page.bindingIds.length }] : []));
  return {
    key: positions.map(p => p.label).join(' / ') || `Funkcja ${index + 1} · poza ulubionymi`,
    slotIndex: positions[0]?.slot, slotCount: positions[0]?.count, touch: true,
  };
}

/** Options reference existing commands. In particular a generic scene trigger is not a physical key. */
export function orbitOptions(project: Project): OrbitOption[] {
  const sceneMap = new Map(project.scenes.map(s => [s.id, s]));
  const circuits = new Map(project.rooms.flatMap(r => r.circuits).map(c => [c.id, c]));
  const keys: OrbitOption[] = [];
  const sceneKeyCounts = new Map<string, number>();
  for (const point of project.points) {
    if (point.detector || point.deviceType === 'Czujnik') continue;
    const room = project.rooms.find(r => r.id === point.roomId);
    const place = [room && roomName(project, room), point.name].filter(Boolean).join(' · ');
    point.bindings.forEach((binding, index) => {
      if (!binding.target && !binding.hold?.target) return;
      const slot = sourceSlot(point, binding, index);
      const add = (command: Command, hold: boolean) => {
        if (!command.target) return;
        const scene = sceneMap.get(command.target);
        const target = scene?.name || circuits.get(command.target)?.name || 'Odbiornik do ustalenia';
        const id = `key:${encodeURIComponent(point.id)}/${encodeURIComponent(binding.id)}/${hold ? 'hold' : 'press'}`;
        const gesture = hold ? 'Przytrzymanie' : slot.touch ? 'Dotknięcie' : 'Naciśnięcie';
        const source = { ...slot, id, code: point.code || '', place, gesture };
        const detail = [source.code, source.key, gesture, place, binding.label].filter(Boolean).join(' · ');
        keys.push({ id, kind: 'key', title: target, detail, icon: touchBindingIcon(project, { ...binding, ...command }),
          command: { target: command.target, action: command.action }, pointId: point.id, bindingId: binding.id, hold, source });
        if (scene && command.action === startScene) sceneKeyCounts.set(scene.id, (sceneKeyCounts.get(scene.id) ?? 0) + 1);
      };
      add(binding, false);
      if (binding.hold) add(binding.hold, true);
    });
  }
  return [
    ...project.scenes.map(scene => ({
      id: scene.id, kind: 'scene' as const, title: scene.name, icon: scene.icon,
      detail: sceneKeyCounts.has(scene.id) ? `Przypisania klawiszy: ${sceneKeyCounts.get(scene.id)}` : 'Bez przypisanego klawisza',
      command: {target: scene.id, action: startScene},
    })),
    ...keys,
  ];
}

/** Traverse the stored commands for display only; execution and final values belong to the simulator. */
function receiverCommands(project: Project, root: Command) {
  const scenes = new Map(project.scenes.map(s => [s.id, s]));
  const visited = new Set<string>();
  const actions = new Map<string, Set<string>>();
  const pending = [root];
  while (pending.length) {
    const command = pending.pop()!;
    const scene = scenes.get(command.target);
    if (scene) {
      if (command.action === startScene && !visited.has(scene.id)) {
        visited.add(scene.id);
        for (let i = scene.actions.length - 1; i >= 0; i--) pending.push(scene.actions[i]);
      }
    } else {
      const commands = actions.get(command.target) ?? new Set<string>();
      commands.add(command.action);
      actions.set(command.target, commands);
    }
  }
  return actions;
}

function effectValue(project: Project, circuit: Circuit, actions: Set<string>, result?: Simulation) {
  if (result) {
    if (result.changed.includes(circuit.id)) return result.values[circuit.id] || 'Stan nieustalony';
    return result.values[circuit.id] ? `Bez zmiany · ${result.values[circuit.id]}` : 'Stan nieustalony';
  }
  const labels = new Set(Array.from(actions, action =>
    actionProblem(project, { target: circuit.id, action }) ? 'Do ustalenia' : action));
  return [...labels].join(' · ');
}

export function orbitModel(project: Project, options: OrbitOption[], selected: OrbitOption, result?: Simulation): OrbitModel {
  const targetScene = selected.command.action === startScene && project.scenes.find(s => s.id === selected.command.target);
  const sources = selected.kind === 'key' ? [selected] : options.filter(option =>
    option.source && option.command.target === selected.id && option.command.action === startScene);
  const actions = receiverCommands(project, selected.command);
  const rooms = project.rooms.flatMap(room => {
    const effects = room.circuits.flatMap(circuit => {
      const configured = actions.get(circuit.id);
      if (!configured) return [];
      return [{ label: circuit.name, value: effectValue(project, circuit, configured, result),
        icon: touchBindingIcon(project, { id: '', target: circuit.id, action: '' }) }];
    });
    return effects.length ? [{ name: roomName(project, room), icon: roomIcon(room.name), effects }] : [];
  });
  return { kind: selected.kind, title: selected.title, via: selected.kind === 'key' && targetScene ? targetScene.name : null,
    icon: selected.icon, inputs: sources.flatMap(option => option.source ?? []), rooms };
}
