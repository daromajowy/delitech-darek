import { coverage, zoneLabel, deviceAction, homeName, homePort, homePorts, readingPorts, readingCommand, readingDestination, zoneStateId, ruleText, type ReadingPort } from './home-devices';
import { commandsOf, keyPressId, type KeyPress } from './key-commands';
import { isTemperatureStep, temperatureUp } from './circuit-catalog';
import { actionProblem, type Command } from './behavior';
import { actionDescription, pendingLight } from './scene-timing';
import type { DetectorSimulation } from './detector-behavior';
import { detectorKinds } from './detector-config';
import { roomIcon, type Binding, type Circuit, type DetectorEvent, type DetectorKind, type Point, type Project, type Room } from './model';
import { f50Display, keyLabel, keyPosition, moduleAt } from './sensor-layout';
import { panelKeyZones, type KeyZone } from './panel-artwork';
import { isLsTouch, touchBindingIcon, touchPages } from './touch-pages';
import { roomFloor, roomLabels } from './floors';
import { affectedRoomIds, sceneChoiceLabels, sceneHeading, sceneRoomsLabel } from './scene-rooms';

export interface OrbitSource {
  ownerId?: string;
  bindingId?: string;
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
  lcd?: boolean;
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
  { kind: 'scene'; command: Command; tileTitle: string }
  | { kind: 'key'; command: Command; commands?: Command[] }
  | { kind: 'reading'; command: Command; port: ReadingPort; source: OrbitSource }
  | { kind: 'sensor'; pointId: string; event: DetectorEvent; eventLabel: string; source: OrbitSource; actions: Binding[] }
);

export interface OrbitModel {
  kind: OrbitOption['kind'];
  group?: { count: number; scenes: string[] };
  sceneId?: string;
  scene?: { title: string; rooms: string };
  title: string;
  via: string | null;
  icon: string;
  inputs: OrbitSource[];
  rooms: { id: string; name: string; icon: string; zones?: string[]; effects: {
    ownerId?: string; label: string; category: Circuit['kind']; value: string; icon: string; executed?: boolean;
    before?: string; pendingAction?: string; scheduled?: boolean;
  }[] }[];
}

const startScene = 'Uruchom scenę';
function gestureCount(n: number) {
  const few = n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14);
  return n + (few ? ' działania' : ' działań');
}

function eventText(kind: DetectorKind, event: DetectorEvent) {
  if (kind === 'motion') return event === 'detected' ? 'Wykrycie ruchu' : 'Brak ruchu';
  if (kind === 'presence' || kind === 'multi') return event === 'detected' ? 'Wykrycie obecności' : 'Brak obecności';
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
    const module = moduleAt(point,index);
    const zones = point.photoId ? [] : panelKeyZones(module);
    return { key: `Klawisz ${keyLabel(point,index)}`, slotIndex: keyPosition(point,index).key, slotCount: module.bindings.length,
      touch: false, zones: zones.length ? zones : undefined, lcd: !!zones.length && module.sensor === f50Display };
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
      const add = (press: KeyPress, hold: boolean) => {
        const commands = commandsOf(press).filter(cmd => cmd.target);
        if (!commands.length) return;
        const [command] = commands;
        const names = commands.map(c => {
          const name = sceneLabels.get(c.target) || circuits.get(c.target)?.name || homePort(project, c.target)?.label || 'Odbiornik do ustalenia';
          return isTemperatureStep(c.action) ? name + (c.action===temperatureUp ? ' +1°C' : ' −1°C') : name;
        });
        const target = names.length > 1 ? (binding.label || slot.key) + ' · ' + gestureCount(names.length) : names[0];
        const id = keyPressId(point.id, binding.id, hold);
        const gesture = hold ? 'Przytrzymanie' : slot.touch ? 'Dotknięcie' : 'Naciśnięcie';
        const source = { ...slot, id, device: point.frame ? 'JUNG LS 990 · M' + (keyPosition(point,index).module+1) + ' · ' + moduleAt(point,index).sensor : point.model || point.sensor, code: point.code || '', place, gesture };
        const detail = [source.code, source.panel && (point.model || point.sensor), names.length === 1 || binding.label ? source.key : '', gesture, place, names.length > 1 ? names.join(', ') : binding.label].filter(Boolean).join(' · ');
        devices.push({ id, kind: 'key', title: target, detail, icon: commands.length > 1 ? 'Layers' : touchBindingIcon(project, { id: binding.id, ...command }),
          command, ...(commands.length > 1 ? {commands} : {}), pointId: point.id, bindingId: binding.id, hold, source });
        for (const cmd of commands) {
          if (sceneMap.has(cmd.target) && cmd.action === startScene)
            sceneKeyCounts.set(cmd.target, (sceneKeyCounts.get(cmd.target) ?? 0) + 1);
        }
      };
      add(binding, false);
      if (binding.hold) add(binding.hold, true);
    });
  }
  for (const port of readingPorts(project)) {
    const command = readingCommand(project,port);
    if (!command) continue;
    const target = command.target;
    const id = 'reading:' + port.id;
    const { code, title, place, field, icon } = port;
    const source = {id, code, device: title, place, key: field.name,
      gesture: ruleText(port).split(' · ')[0].slice(field.name.length).trim(), icon, touch: false};
    devices.push({kind:'reading', id, title: field.name, detail: code + ' · ' + title + ' · ' + (sceneLabels.get(target) ?? readingDestination(project,port)),
      port, icon, source, command, pointId:port.measurement ? port.ownerId : undefined});
    if (sceneMap.has(target)) sceneSensorCounts.set(target, (sceneSensorCounts.get(target) ?? 0) + 1);
  }
  return [
    ...project.scenes.map(scene => ({
      id: scene.id, kind: 'scene' as const, title: sceneLabels.get(scene.id)!, tileTitle: sceneHeading(project, scene), icon: scene.icon,
      detail: [sceneKeyCounts.has(scene.id) && `Przypisania klawiszy: ${sceneKeyCounts.get(scene.id)}`,
        sceneSensorCounts.has(scene.id) && `Zdarzenia czujników: ${sceneSensorCounts.get(scene.id)}`].filter(Boolean).join(' · ') || 'Bez przypisanych urządzeń',
      command: {target: scene.id, action: startScene},
    })),
    ...devices,
  ];
}

/** Traverse the stored commands for display only; execution and final values belong to the simulator. */
function receiverCommands(project: Project, roots: Command[], sensor: boolean) {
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
      commands.add(actionProblem(project, command, sensor && !inScene, inScene) ? 'Do ustalenia' : actionDescription(command));
      actions.set(command.target, commands);
    }
  }
  return actions;
}

function effectValue(circuit: Circuit, actions: Set<string>, sensor: boolean, result?: DetectorSimulation) {
  if (result) {
    const pending = pendingLight(result, circuit.id);
    if (pending) return [result.values[circuit.id], pending].filter(Boolean).join(' → ');
    const automation = sensor && result.controlEffects?.[circuit.id];
    if (automation) return result.changed.includes(circuit.id) && result.values[circuit.id] ? `${result.values[circuit.id]} · ${automation}` : automation;
    if (result.changed.includes(circuit.id)) return result.values[circuit.id] || 'Stan nieustalony';
    if (sensor) return result.values[circuit.id] ? `Bez zmiany · ${result.values[circuit.id]}` : 'Pominięto';
    return result.values[circuit.id] ? `Bez zmiany · ${result.values[circuit.id]}` : 'Stan nieustalony';
  }
  return [...actions].join(' · ');
}

export function orbitCommands(option: OrbitOption): Command[] {
  if (option.kind === 'sensor') return option.actions;
  return option.kind === 'key' && option.commands ? option.commands : [option.command];
}

export type OrbitRoomGroup = {roomId?: string; title: string; icon: string; items: OrbitOption[]};

// Only the navigation list repeats a shared gesture. The simulator still receives
// the original command, including all its targets, exactly once.
export function orbitRoomGroups(project: Project, options: OrbitOption[]) {
  const labels = roomLabels(project);
  const groups = new Map<string,OrbitRoomGroup>();
  const floors = new Map(project.floors?.map((floor,i) => [floor.id,i]));
  const order = (room: Room) => floors.get(roomFloor(project,room)?.id ?? '') ?? floors.size;
  const targets = new Map<string,string[]>();
  for (const room of [...project.rooms].sort((a,b) => order(a)-order(b))) {
    groups.set(room.id,{roomId:room.id, title:labels.get(room.id) || 'Bez nazwy', icon:roomIcon(room.name), items:[]});
    for (const circuit of room.circuits) targets.set(circuit.id,[room.id]);
  }
  const whole: OrbitRoomGroup = {title:'Cały projekt',icon:'House',items:[]};
  const points = new Map(project.points.map(point => [point.id,point.roomId]));
  const scenes = new Map(project.scenes.map(scene => [scene.id,scene]));
  for (const device of project.homeDevices ?? []) {
    const ids = device.zones?.length ? coverage(device) : device.roomIds.length ? device.roomIds : device.locationRoomId ? [device.locationRoomId] : [];
    for (const channel of device.channels) targets.set(channel.id,ids);
  }
  for (const option of options) {
    if (option.kind === 'scene') continue;
    const source = option.pointId && points.get(option.pointId);
    const rooms = new Set<OrbitRoomGroup>();
    const include = (id?: string) => {
      const room = id && groups.get(id);
      if (room) rooms.add(room);
    };
    if (option.kind === 'key') {
      for (const {target} of orbitCommands(option)) {
        const scene = scenes.get(target);
        if (scene && !targets.has(target)) targets.set(target,affectedRoomIds(project,scene));
        targets.get(target)?.forEach(include);
      }
    } else if (option.kind === 'reading') {
      include(option.port.roomId);
      targets.get(option.port.id)?.forEach(include);
    }
    if (!rooms.size) include(source);
    if (!rooms.size) rooms.add(whole);
    for (const room of rooms) room.items.push(option);
  }
  return [...groups.values(),whole].filter(group => group.items.length);
}

export function needsInitialState(action: string) {
  return isTemperatureStep(action) || ['Włącz / wyłącz','Otwórz / zamknij','Rozjaśnij','Przyciemnij'].includes(action);
}

export function orbitModel(project: Project, options: OrbitOption[], selected: OrbitOption, result?: DetectorSimulation,
  previous?: DetectorSimulation['values']): OrbitModel {
  const sensor = selected.kind === 'sensor';
  const zone = selected.kind === 'reading' && selected.port.channel.rule?.command?.scope === 'room' ? selected.port.roomId : undefined;
  const zoneRoom = zone && project.rooms.find(room => room.id === zone);
  const roots = orbitCommands(selected);
  const group = selected.kind === 'key' && roots.length > 1 ? {
    count: roots.length,
    scenes: roots.flatMap(cmd => project.scenes.find(s => s.id === cmd.target)?.name ?? []),
  } : undefined;
  const singleScene = roots.length && roots.every(a => a.action === startScene && a.target === roots[0].target)
    ? project.scenes.find(s => s.id === roots[0].target) : undefined;
  const scene = singleScene && !sensor && !group
    ? { title: sceneHeading(project, singleScene), rooms: sceneRoomsLabel(project, singleScene, '') } : undefined;
  const sources = selected.kind !== 'scene' ? [selected] : options.filter(option =>
    option.source && orbitCommands(option).some(a => a.target === selected.id && a.action === startScene));
  const actions = receiverCommands(project, roots, sensor);
  const relative = new Map(selected.kind === 'key'
    ? roots.filter(cmd => needsInitialState(cmd.action)).map(cmd => [cmd.target, cmd.action]) : []);
  const rooms: OrbitModel['rooms'] = project.rooms.flatMap(room => {
    const effects = room.circuits.flatMap(circuit => {
      const configured = actions.get(circuit.id);
      if (!configured) return [];
      // Only show a transition when the simulator knows both states. A missing
      // starting value must never be treated as an actual "off" command.
      const action = relative.get(circuit.id);
      const before = action && result?.changed.includes(circuit.id) ? previous?.[circuit.id] : undefined;
      const pendingAction = result && action && !result.values[circuit.id] && !actionProblem(project, {target:circuit.id, action})
        ? action : undefined;
      return [{ ownerId:circuit.id, label: circuit.name, category: circuit.kind || 'Pozostałe', value: effectValue(circuit, configured, sensor, result),
        ...(result && pendingLight(result, circuit.id) ? {scheduled: true} : {}),
        ...(before ? {before} : {}), ...(pendingAction ? {pendingAction} : {}),
        ...(result ? {executed: result.changed.includes(circuit.id) || (sensor && !!result.controlEffects?.[circuit.id])} : {}),
        icon: touchBindingIcon(project, { id: '', target: circuit.id, action: '' }) }];
    });
    return effects.length ? [{ id: room.id, name: roomName(project, room), icon: roomIcon(room.name), effects }] : [];
  });
  const ports = homePorts(project);
  for (const device of project.homeDevices ?? []) {
    const effects = ports.filter(port => port.device.id === device.id && actions.has(port.id)).map(port => {
      const stateId = zone ? zoneStateId(port.id,zone) : port.id;
      const executed = result?.changed.includes(stateId);
      const value = result
        ? executed ? result.values[stateId] || 'Poprzedni tryb nieznany'
          : ['Bez zmiany', result.values[stateId]].filter(Boolean).join(' · ')
        : [...actions.get(port.id)!].map(action => deviceAction(port,action)).join(' · ');
      const label = device.zones?.length ? port.field.name+' · '+zoneLabel(project,device,zone) : zoneRoom ? port.field.name + ' · Strefa ' + roomName(project, zoneRoom) : port.field.name;
      return { ownerId:device.id, label, category: port.category, value, icon: port.icon, executed };
    });
    if (effects.length) rooms.push({id: device.id, name: homeName(device), zones: coverage(device,zone), icon: effects[0].icon, effects});
  }
  return { kind: selected.kind, ...(group ? {group} : {}), ...(scene ? {scene,sceneId:singleScene?.id} : {}),
    title: sensor ? selected.eventLabel : selected.title, via: selected.kind !== 'scene' && singleScene ? singleScene.name : null,
    icon: selected.icon, inputs: sources.flatMap(option => option.source ? [{...option.source, bindingId:option.bindingId,
      ownerId:option.kind==='reading' ? option.port.ownerId : option.pointId}] : []), rooms };
}
