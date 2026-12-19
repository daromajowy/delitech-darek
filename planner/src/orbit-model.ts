import { canRead, deviceAction, homeName, homePort, homePorts, ruleText, type HomePort } from './home-devices';
import { actionProblem, type Command } from './behavior';
import type { DetectorSimulation } from './detector-behavior';
import { detectorKinds } from './detector-config';
import { roomIcon, type Binding, type Circuit, type DetectorEvent, type DetectorKind, type Point, type Project, type Room } from './model';
import { panelKeyZones, type KeyZone } from './panel-artwork';
import { isLsTouch, touchBindingIcon, touchPages } from './touch-pages';
import { sceneChoiceLabels } from './scene-rooms';

export interface OrbitSource {
  id: string;
  code: string;
  device?: string;
  place: string;
  key: string;
  gesture: string;
  slotIndex?: number;
  slotCount?: number;
  touch: boolean;
  panel?: Point;
  zones?: KeyZone[];
  icon?: string;
}

interface OptionLabel {
  id: string;
  title: string;
  detail: string;
  icon: string;
  pointId?: string;
  bindingId?: string;
  hold?: boolean;
  source?: OrbitSource;
}

export type OrbitOption = OptionLabel & (
  { kind: 'scene' | 'key'; command: Command }
  | { kind: 'reading'; command: Command; port: HomePort; source: OrbitSource }
  | { kind: 'sensor'; pointId: string; event: DetectorEvent; eventLabel: string; source: OrbitSource; actions: Binding[] }
);

export interface OrbitModel {
  kind: OrbitOption['kind'];
  title: string;
  via: string | null;
  icon: string;
  inputs: OrbitSource[];
  rooms: { id: string; name: string; icon: string; zones?: string[]; effects: { label: string; category: Circuit['kind']; value: string; icon: string; executed?: boolean }[] }[];
}

const startScene = 'Uruchom scenę';

function eventText(kind: DetectorKind, event: DetectorEvent) {
  if (kind === 'motion') return event === 'detected' ? 'Wykrycie ruchu' : 'Brak ruchu';
  if (kind === 'presence') return event === 'detected' ? 'Wykrycie obecności' : 'Brak obecności';
  return `${event === 'opened' ? 'Otwarcie' : 'Zamknięcie'} ${kind === 'door' ? 'drzwi' : 'okna'}`;
}

function roomName(project: Project, room: Room) {
  const repeated = project.rooms.some(other => other !== room && other.name === room.name);
  return repeated && room.floor ? `${room.name} (${room.floor})` : room.name;
}

function sourceSlot(point: Point, binding: Binding, index: number) {
  if (!isLsTouch(point)) {
    if (point.deviceType === 'Panel dotykowy' || point.sensor === 'JUNG Smart Control 5″')
      return { key: `Pole ${index + 1}`, slotIndex: index, slotCount: point.bindings.length, touch: true, panel: point };
    const zones = point.photoId ? [] : panelKeyZones(point);
    return { key: `Klawisz ${index + 1}`, slotIndex: index, slotCount: point.bindings.length,
      touch: false, zones: zones.length ? zones : undefined };
  }
  const positions = touchPages(point).flatMap((page, pageIndex) => page.bindingIds.flatMap((id, slot) =>
    id === binding.id ? [{ label: `${page.name || `Strona ${pageIndex + 1}`} · pole ${slot + 1}`, slot, count: page.bindingIds.length }] : []));
  return {
    key: positions.map(p => p.label).join(' / ') || `Funkcja ${index + 1} · poza ulubionymi`,
    slotIndex: positions[0]?.slot, slotCount: positions[0]?.count, touch: true, panel: point,
  };
}

/** Options reference existing commands. In particular a generic scene trigger is not a physical key. */
export function orbitOptions(project: Project): OrbitOption[] {
  const sceneMap = new Map(project.scenes.map(s => [s.id, s]));
  const sceneLabels = sceneChoiceLabels(project);
  const circuits = new Map(project.rooms.flatMap(r => r.circuits).map(c => [c.id, c]));
  const devices: OrbitOption[] = [];
  const sceneKeyCounts = new Map<string, number>();
  const sceneSensorCounts = new Map<string, number>();
  for (const point of project.points) {
    const room = project.rooms.find(r => r.id === point.roomId);
    const place = [room && roomName(project, room), point.name].filter(Boolean).join(' · ');
    const detector = point.detector;
    if (detector) {
      const { label, icon, events } = detectorKinds[detector.kind];
      for (const event of events) {
        const eventLabel = eventText(detector.kind, event);
        const id = `sensor:${encodeURIComponent(point.id)}/${event}`;
        const actions = detector.rules.filter(rule => rule.event === event).flatMap(rule => rule.actions);
        const source = { id, code: point.code || '', place, key: label, gesture: eventLabel, touch: false, icon };
        devices.push({ kind: 'sensor', id, title: point.name || label, detail: [point.code, room && roomName(project, room), label].filter(Boolean).join(' · '),
          icon, pointId: point.id, event, eventLabel, source, actions });
        for (const target of new Set(actions.filter(a => a.action === startScene && sceneMap.has(a.target)).map(a => a.target))) {
          sceneSensorCounts.set(target, (sceneSensorCounts.get(target) ?? 0) + 1);
        }
      }
      continue;
    }
    if (point.deviceType === 'Czujnik') continue;
    point.bindings.forEach((binding, index) => {
      if (!binding.target && !binding.hold?.target) return;
      const slot = sourceSlot(point, binding, index);
      const add = (command: Command, hold: boolean) => {
        if (!command.target) return;
        const scene = sceneMap.get(command.target);
        const target = sceneLabels.get(command.target) || circuits.get(command.target)?.name || homePort(project, command.target)?.label || 'Odbiornik do ustalenia';
        const id = `key:${encodeURIComponent(point.id)}/${encodeURIComponent(binding.id)}/${hold ? 'hold' : 'press'}`;
        const gesture = hold ? 'Przytrzymanie' : slot.touch ? 'Dotknięcie' : 'Naciśnięcie';
        const source = { ...slot, id, device: point.model || point.sensor, code: point.code || '', place, gesture };
        const detail = [source.code, source.panel && (point.model || point.sensor), source.key, gesture, place, binding.label].filter(Boolean).join(' · ');
        devices.push({ id, kind: 'key', title: target, detail, icon: touchBindingIcon(project, { ...binding, ...command }),
          command: { target: command.target, action: command.action }, pointId: point.id, bindingId: binding.id, hold, source });
        if (scene && command.action === startScene) sceneKeyCounts.set(scene.id, (sceneKeyCounts.get(scene.id) ?? 0) + 1);
      };
      add(binding, false);
      if (binding.hold) add(binding.hold, true);
    });
  }
  for (const port of homePorts(project)) {
    const target = port.channel.rule?.sceneId;
    if (!target || !sceneMap.has(target) || !canRead(port)) continue;
    const id = 'reading:' + port.id;
    const { device, field, icon } = port;
    const source = {id, code: device.code, device: device.name, place: device.location, key: field.name,
      gesture: ruleText(port).split(' · ')[0].slice(field.name.length).trim(), icon, touch: false};
    devices.push({kind:'reading', id, title: field.name, detail: homeName(device) + ' · ' + sceneLabels.get(target),
      port, icon, source, command: {target,action:startScene}});
    sceneSensorCounts.set(target, (sceneSensorCounts.get(target) ?? 0) + 1);
  }
  return [
    ...project.scenes.map(scene => ({
      id: scene.id, kind: 'scene' as const, title: sceneLabels.get(scene.id)!, icon: scene.icon,
      detail: [sceneKeyCounts.has(scene.id) && `Przypisania klawiszy: ${sceneKeyCounts.get(scene.id)}`,
        sceneSensorCounts.has(scene.id) && `Zdarzenia czujników: ${sceneSensorCounts.get(scene.id)}`].filter(Boolean).join(' · ') || 'Bez przypisanych urządzeń',
      command: {target: scene.id, action: startScene},
    })),
    ...devices,
  ];
}

/** Traverse the stored commands for display only; execution and final values belong to the simulator. */
function receiverCommands(project: Project, roots: Command[]) {
  const scenes = new Map(project.scenes.map(s => [s.id, s]));
  const visited = new Set<string>();
  const actions = new Map<string, Set<string>>();
  const pending = roots.map(command => ({ command, inScene: false })).reverse();
  while (pending.length) {
    const { command, inScene } = pending.pop()!;
    const scene = scenes.get(command.target);
    if (scene) {
      if (command.action === startScene && !visited.has(scene.id)) {
        visited.add(scene.id);
        for (let i = scene.actions.length - 1; i >= 0; i--) pending.push({ command: scene.actions[i], inScene: true });
      }
    } else {
      const commands = actions.get(command.target) ?? new Set<string>();
      commands.add(inScene && actionProblem(project, command, false, true) ? 'Do ustalenia' : command.action);
      actions.set(command.target, commands);
    }
  }
  return actions;
}

function effectValue(project: Project, circuit: Circuit, actions: Set<string>, sensor: boolean, result?: DetectorSimulation) {
  if (result) {
    const automation = sensor && result.controlEffects?.[circuit.id];
    if (automation) return result.changed.includes(circuit.id) && result.values[circuit.id] ? `${result.values[circuit.id]} · ${automation}` : automation;
    if (result.changed.includes(circuit.id)) return result.values[circuit.id] || 'Stan nieustalony';
    if (sensor) return result.values[circuit.id] ? `Bez zmiany · ${result.values[circuit.id]}` : 'Pominięto';
    return result.values[circuit.id] ? `Bez zmiany · ${result.values[circuit.id]}` : 'Stan nieustalony';
  }
  const labels = new Set(Array.from(actions, action =>
    actionProblem(project, { target: circuit.id, action }, sensor) ? 'Do ustalenia' : action));
  return [...labels].join(' · ');
}

export function orbitModel(project: Project, options: OrbitOption[], selected: OrbitOption, result?: DetectorSimulation): OrbitModel {
  const sensor = selected.kind === 'sensor';
  const roots = sensor ? selected.actions : [selected.command];
  const singleScene = roots.length && roots.every(a => a.action === startScene && a.target === roots[0].target)
    ? project.scenes.find(s => s.id === roots[0].target) : undefined;
  const sources = selected.kind !== 'scene' ? [selected] : options.filter(option =>
    option.source && (option.kind === 'sensor' ? option.actions : [option.command]).some(a => a.target === selected.id && a.action === startScene));
  const actions = receiverCommands(project, roots);
  const rooms: OrbitModel['rooms'] = project.rooms.flatMap(room => {
    const effects = room.circuits.flatMap(circuit => {
      const configured = actions.get(circuit.id);
      if (!configured) return [];
      return [{ label: circuit.name, category: circuit.kind || 'Pozostałe', value: effectValue(project, circuit, configured, sensor, result),
        ...(result ? {executed: result.changed.includes(circuit.id) || (sensor && !!result.controlEffects?.[circuit.id])} : {}),
        icon: touchBindingIcon(project, { id: '', target: circuit.id, action: '' }) }];
    });
    return effects.length ? [{ id: room.id, name: roomName(project, room), icon: roomIcon(room.name), effects }] : [];
  });
  const ports = homePorts(project);
  for (const device of project.homeDevices ?? []) {
    const effects = ports.filter(port => port.device.id === device.id && actions.has(port.id)).map(port => {
      const executed = result?.changed.includes(port.id);
      const value = result
        ? executed ? result.values[port.id] || 'Poprzedni tryb nieznany'
          : ['Bez zmiany', result.values[port.id]].filter(Boolean).join(' · ')
        : [...actions.get(port.id)!].map(action => deviceAction(port,action)).join(' · ');
      return { label: port.field.name, category: port.category, value, icon: port.icon, executed };
    });
    if (effects.length) rooms.push({id: device.id, name: homeName(device), zones: device.roomIds, icon: effects[0].icon, effects});
  }
  return { kind: selected.kind, title: sensor ? selected.eventLabel : selected.title, via: selected.kind !== 'scene' && singleScene ? singleScene.name : null,
    icon: selected.icon, inputs: sources.flatMap(option => option.source ?? []), rooms };
}
