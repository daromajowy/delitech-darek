import { defaultSet, wallControls } from './wall-set';
import { inAutomation, outsideHeating, movableShades, garden, alerts, planGroups, passive, signals, type Scope } from './installation';
import { controls, newCircuit, type Category, type Circuit, type DetectorKind, type Placement, type Project, type Room } from './model';
import { isContact } from './detector-config';
import { isBlind, tiltOnly } from './scene-timing';
import { roomFloor, samePlan } from './floors';
import { roofWindow, temperatureControl } from './circuit-catalog';
import { isRoomSensor, mountingRoom, type RoomSensor } from './home-devices';
import { pointInPolygon, roomVertices } from './room-geometry';

export const circuitLimit = 200;
export const categoryLabels: Record<Category, string> = {
  Oświetlenie: 'Światło', Osłony: 'Osłony', Klimat: 'Klimat', 'Muzyka i kino': 'Multimedia',
  'Ochrona i dostęp': 'Ochrona', 'Energia i ładowanie': 'Energia', 'Ogród i woda': 'Ogród', Zewnętrzne: 'Zewnętrzne', Pozostałe: 'Inne',
};
export const isIntegration = (kind: Category) => ['Muzyka i kino', 'Ochrona i dostęp', 'Energia i ładowanie', 'Ogród i woda'].includes(kind);

export function circuitChoices(kind: Category, current?: string) {
  const choices = controls[kind].filter(value => value !== 'Do ustalenia');
  // Existing projects may contain a device now offered as a whole-house integration.
  if (current && !controls[kind].includes(current)) choices.unshift(current);
  if (controls[kind].includes('Do ustalenia')) choices.push('Do ustalenia');
  return choices;
}

export function expandedChoices(kind: Category, control?: string) {
  const extra = kind === 'Zewnętrzne' ? outsideHeating : kind === 'Osłony' ? movableShades :
    kind === 'Ogród i woda' ? garden : kind === 'Ochrona i dostęp' ? ['Przejście',...alerts] : [];
  return [...new Set([...circuitChoices(kind,control).filter(k=>k !== 'Do ustalenia'), ...extra, ...(controls[kind].includes('Do ustalenia') ? ['Do ustalenia'] : [])])];
}

export function offersMulti(kind: Category): kind is 'Klimat' | 'Oświetlenie' {
  return kind === 'Klimat' || kind === 'Oświetlenie';
}

function circuitName(room: Room, item: Circuit) {
  const {kind, control} = item;
  const temperature = kind === 'Klimat' && control === temperatureControl;
  const specific = !controls[kind].includes(control) || temperature || ((kind === 'Zewnętrzne' || isIntegration(kind)) && control !== 'Do ustalenia') || (kind === 'Osłony' && control === roofWindow);
  const base = temperature ? 'Temperatura' : specific ? control : kind === 'Zewnętrzne' ? 'Obwód zewnętrzny' :
    kind === 'Klimat' ? 'Strefa' : kind === 'Osłony' ? 'Osłona' : kind === 'Pozostałe' ? 'Obwód' : categoryLabels[kind];
  const names = new Set(room.circuits.filter(c => c.id !== item.id).map(c => c.name.trim().toLocaleLowerCase('pl')));
  if (specific && !names.has(base.toLocaleLowerCase('pl'))) return base;
  let i = specific ? 2 : 1;
  while (names.has(`${base} ${i}`.toLocaleLowerCase('pl'))) i++;
  return `${base} ${i}`;
}

export function createRoomCircuit(room: Room, kind: Category, control?: string, scope?: Scope): Circuit {
  const item = newCircuit(kind);
  if (control && (expandedChoices(kind).includes(control) || planGroups.some(([,k,options])=>k===kind && options.includes(control)))) item.control = control;
  if (scope) item.scope = scope;
  if (wallControls.includes(item.control)) item.wallSet=defaultSet(item.control);
  if (passive.includes(item.control)) item.scope = 'plan';
  else if (!scope && (signals.includes(item.control) || item.control === 'Przejście' || kind === 'Muzyka i kino')) item.scope = 'integration';
  item.name = circuitName(room, item);
  return item;
}

export function changeCircuitControl(room: Room, item: Circuit, control: string, scenes: Project['scenes'] = []) {
  const updateName = (item.kind === 'Zewnętrzne' || isIntegration(item.kind) || (item.kind === 'Osłony' && [item.control, control].includes(roofWindow))
    || (item.kind === 'Klimat' && [item.control, control].includes(temperatureControl)))
    && item.name === circuitName(room, item);
  const hadSlats = isBlind(item);
  if (item.control === 'DALI' && control !== 'DALI') {
    delete item.dali;
    if (item.details?.method === 'DALI') delete item.details.method;
  }
  item.control = control;
  if (hadSlats && !isBlind(item)) {
    for (const scene of scenes) for (const action of scene.actions) {
      if (action.target !== item.id) continue;
      delete action.slatAngle;
      if (action.action === tiltOnly) action.action = 'Do ustalenia';
    }
  }
  if (updateName) item.name = circuitName(room, item);
}

type FunctionDetector = Exclude<DetectorKind, 'motion'>;
export function isFunctionDetector(kind?: DetectorKind): kind is FunctionDetector {
  return kind === 'multi' || kind === 'presence' || isContact(kind);
}
export type CircuitSource = { kind: Category; roomId: string; circuitId?: string; pin?: number; scope?: Scope; control?: string; sensor?: { kind: RoomSensor | FunctionDetector; id?: string } };
function detectorCategory(detector: FunctionDetector): Category {
  return isContact(detector) ? 'Ochrona i dostęp' : detector === 'presence' ? 'Oświetlenie' : 'Klimat';
}
export function detectorSource(room: Room, detector: FunctionDetector, id?: string): CircuitSource {
  return { kind: detectorCategory(detector), roomId: room.id, sensor: { kind: detector, id } };
}
export function roomSensorSource(room: Room, kind: RoomSensor, id?: string): CircuitSource {
  return { kind: kind === 'leak' ? 'Ochrona i dostęp' : 'Klimat', roomId: room.id, sensor: { kind, id } };
}
export function humiditySource(room: Room, id?: string): CircuitSource {
  return roomSensorSource(room, 'humidity', id);
}
export function multiSource(room: Room, id?: string, kind: 'Klimat' | 'Oświetlenie' = 'Klimat'): CircuitSource {
  return { kind, roomId: room.id, sensor: { kind: 'multi', id } };
}
export type CircuitDrop = { room: Room; position?: Placement } | { error: string };

// Resolve only against rooms from the displayed floor, including concave outlines.
// A palette tile creates in the target room. A named circuit keeps its owner and bindings.
export function resolveCircuitDrop(rooms: Room[], source: CircuitSource, target: Placement | string, project?: Project): CircuitDrop {
  const owner = rooms.find(r => r.id === source.roomId);
  if (!owner || (source.circuitId && !owner.circuits.some(c => c.id === source.circuitId))) {
    return { error: 'Wybierz obwód na bieżącej kondygnacji.' };
  }
  if (owner.circuits.some(c=>c.id===source.circuitId && c.dali?.members)) return {error:'Grupę DALI oznaczają jej oprawy.'};
  const sensor = source.sensor;
  if (sensor) {
    const allowed = sensor.kind === 'multi' ? offersMulti(source.kind) : isRoomSensor(sensor.kind)
      ? roomSensorSource(owner, sensor.kind).kind === source.kind : detectorCategory(sensor.kind) === source.kind;
    if (!project || !allowed || source.circuitId) return { error: 'Wybierz czujnik w pomieszczeniu montażu.' };
    if (!isRoomSensor(sensor.kind)) {
      if (sensor.id && !project.points.some(pt => pt.id === sensor.id && pt.detector?.kind === sensor.kind && pt.roomId === owner.id))
        return { error: 'Wybierz czujnik w pomieszczeniu montażu.' };
      if (!sensor.id && project.points.length >= 500) return { error: 'W projekcie jest już 500 punktów.' };
    } else {
      const device = project.homeDevices?.find(d => d.kind === sensor.kind && d.id === sensor.id);
      if (sensor.id && (!device || mountingRoom(project, device)?.id !== owner.id)) return { error: 'Wybierz czujnik w pomieszczeniu montażu.' };
      if (!sensor.id && (project.homeDevices?.length ?? 0) >= 250) return { error: 'W projekcie jest już 250 urządzeń.' };
    }
  }
  let room: Room | undefined;
  if (typeof target === 'string') {
    room = rooms.find(r => r.id === target);
    if (sensor?.id) return { error: 'Upuść czujnik na rzucie pomieszczenia montażu.' };
    if (source.circuitId) return { error: 'Aby ustawić pozycję obwodu, upuść go na rzucie.' };
  } else {
    if (![target.x, target.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return { error: 'Upuść kafelek na rzucie.' };
    const matches = rooms.filter(r => r.planArea && samePlan(r.planArea, target)
      && pointInPolygon(target, roomVertices(r.planArea)));
    room = matches.includes(owner) ? owner : matches.length === 1 ? matches[0] : undefined;
    if (source.control === 'Trasa teletechniczna' || owner.circuits.some(c=>c.id===source.circuitId && c.control==='Trasa teletechniczna')) room=owner;
    if (matches.length > 1 && !room) return { error: 'Obrysy nakładają się. Wybierz pokój i spróbuj ponownie.' };
    // Doors and windows often sit on the wall just outside the room outline.
    if (source.kind === 'Zewnętrzne' || source.scope==='plan' || owner.circuits.some(c=>c.id===source.circuitId && !inAutomation(c)) || (sensor && !isRoomSensor(sensor.kind) && isContact(sensor.kind))) {
      const plan = owner.planArea ?? (project && roomFloor(project, owner)?.plan);
      if ((plan && !samePlan(target, plan)) || ('floorId' in target && target.floorId && owner.floorId && target.floorId !== owner.floorId))
        return { error: 'Wybierz rzut właściwej kondygnacji.' };
      if (!matches.length) room = owner;
    }
    if (!room && !owner.planArea) room = owner;
    if (room && sensor?.id && room !== owner) {
      return { error: `Czujnik należy do pomieszczenia „${owner.name}”. Zmień pomieszczenie montażu w ustawieniach czujnika.` };
    }
    if (room && sensor && project && !samePlan(target, room.planArea ?? roomFloor(project, room)?.plan)) {
      return { error: 'Wybierz rzut pomieszczenia montażu.' };
    }
    if (room && source.circuitId && room !== owner) {
      return { error: `Ten obwód należy do pomieszczenia „${owner.name}”. Umieść go w jego obrysie.` };
    }
  }
  if (!room) return { error: 'Upuść kafelek wewnątrz obrysu pomieszczenia.' };
  if (!sensor && !source.circuitId && room.circuits.length >= circuitLimit) return { error: `${room.name} — limit ${circuitLimit} obwodów.` };
  return typeof target === 'string' ? { room } : { room, position: target };
}

// Codes identify the same placed circuits in the drawing and its accompanying tables.
export function circuitCodes(project: Project) {
  const placed = project.rooms.flatMap(r => r.circuits).filter(c => c.placement);
  return new Map(placed.map(c => [c.id, (inAutomation(c) ? 'O-' : 'I-') + String(c.planNumber).padStart(2, '0')]));
}
