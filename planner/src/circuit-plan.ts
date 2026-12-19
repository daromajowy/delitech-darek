import { newCircuit, type Category, type Circuit, type Placement, type Project, type Room } from './model';
import { roomFloor, samePlan } from './floors';
import { mountingRoom } from './home-devices';
import { pointInPolygon, roomVertices } from './room-geometry';

export const circuitLimit = 200;
export const categoryLabels: Record<Category, string> = {
  Oświetlenie: 'Światło', Osłony: 'Osłony', Klimat: 'Klimat', 'Muzyka i kino': 'Multimedia',
  'Ochrona i dostęp': 'Ochrona', 'Energia i ładowanie': 'Energia', 'Ogród i woda': 'Ogród', Pozostałe: 'Inne',
};
export const isIntegration = (kind: Category) => ['Muzyka i kino', 'Ochrona i dostęp', 'Energia i ładowanie', 'Ogród i woda'].includes(kind);

export function createRoomCircuit(room: Room, kind: Category): Circuit {
  const item = newCircuit(kind);
  const base = kind === 'Klimat' ? 'Strefa' : kind === 'Osłony' ? 'Osłona' : kind === 'Pozostałe' ? 'Obwód' : categoryLabels[kind];
  const names = new Set(room.circuits.map(c => c.name.trim().toLocaleLowerCase('pl')));
  let i = 1;
  while (names.has(`${base} ${i}`.toLocaleLowerCase('pl'))) i++;
  item.name = `${base} ${i}`;
  return item;
}

export type CircuitSource = { kind: Category; roomId: string; circuitId?: string; sensor?: { kind: 'humidity' | 'multi'; id?: string } };
export function humiditySource(room: Room, id?: string): CircuitSource {
  return { kind: 'Klimat', roomId: room.id, sensor: { kind: 'humidity', id } };
}
export function multiSource(room: Room, id?: string): CircuitSource {
  return { kind: 'Klimat', roomId: room.id, sensor: { kind: 'multi', id } };
}
export type CircuitDrop = { room: Room; position?: Placement } | { error: string };

// Resolve only against rooms from the displayed floor, including concave outlines.
// A palette tile creates in the target room. A named circuit keeps its owner and bindings.
export function resolveCircuitDrop(rooms: Room[], source: CircuitSource, target: Placement | string, project?: Project): CircuitDrop {
  const owner = rooms.find(r => r.id === source.roomId);
  if (!owner || (source.circuitId && !owner.circuits.some(c => c.id === source.circuitId))) {
    return { error: 'Wybierz obwód na bieżącej kondygnacji.' };
  }
  const sensor = source.sensor;
  if (sensor) {
    if (!project || source.kind !== 'Klimat' || source.circuitId) return { error: 'Wybierz czujnik w pomieszczeniu montażu.' };
    if (sensor.kind === 'multi') {
      if (sensor.id && !project.points.some(pt => pt.id === sensor.id && pt.detector?.kind === 'multi' && pt.roomId === owner.id))
        return { error: 'Wybierz czujnik 3 w 1 w pomieszczeniu montażu.' };
      if (!sensor.id && project.points.length >= 500) return { error: 'W projekcie jest już 500 punktów.' };
    } else {
      const device = project.homeDevices?.find(d => d.kind === 'humidity' && d.id === sensor.id);
      if (sensor.id && (!device || mountingRoom(project, device)?.id !== owner.id)) return { error: 'Wybierz czujnik wilgotności w pomieszczeniu montażu.' };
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
    if (matches.length > 1 && !room) return { error: 'Obrysy nakładają się. Wybierz pokój i spróbuj ponownie.' };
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
  return new Map(placed.map(c => [c.id, 'O-' + String(c.planNumber).padStart(2, '0')]));
}
