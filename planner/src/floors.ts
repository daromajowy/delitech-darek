import { clearPins } from './installation';
import type { FloorPlan, Placement, Project, Room } from './model';
import { pointInPolygon, roomVertices } from './room-geometry';

export const MAX_FLOORS = 100;
export const samePlan = (a?: FloorPlan, b?: FloorPlan) => a?.documentId === b?.documentId && a?.page === b?.page;
export const roomFloor = (p: Project, room?: Room) => room && p.floors?.find(f => room.floorId ? f.id === room.floorId : f.name === room.floor);

export const namedRoom = (room: Room) => !!room.name.trim() && room.name.trim() !== 'Nowe pomieszczenie';

// Only assigned plan pages require a room inventory. A project attachment may be a specification.
export function roomChecks(p: Project) {
  return (p.floors ?? []).filter(f => f.plan).map(floor => {
    const rooms = p.rooms.filter(r => roomFloor(p, r)?.id === floor.id);
    const marked = rooms.filter(r => samePlan(r.planArea, floor.plan)).length;
    const missing = rooms.find(r => !namedRoom(r) || !samePlan(r.planArea, floor.plan));
    const ready = rooms.length > 0 && !missing;
    return { floor, rooms, marked, missing, ready, complete: ready && floor.roomsConfirmed === true };
  });
}

export function updateRoomChecks(before: Project, after: Project) {
  for (const floor of after.floors ?? []) {
    if (!floor.roomsConfirmed) continue;
    const old = before.floors?.find(f => f.id === floor.id);
    const ids = (p: Project) => p.rooms.filter(r => roomFloor(p,r)?.id === floor.id).map(r => r.id);
    const members = new Set(ids(before));
    const rooms = after.rooms.filter(r => roomFloor(after,r)?.id === floor.id);
    if (!floor.plan || !samePlan(old?.plan,floor.plan) || rooms.length !== members.size ||
      rooms.some(r => !members.has(r.id) || !namedRoom(r) || !samePlan(r.planArea,floor.plan))) delete floor.roomsConfirmed;
  }
}

export function keepPosition(project: Project, from: Room, to: Room, pos?: Placement, exterior = false) {
  if (!pos) return true;
  const floor = roomFloor(project, to);
  if ((from.floorId ?? from.floor) !== (to.floorId ?? to.floor)) return false;
  if (!samePlan(pos, to.planArea ?? floor?.plan)) return false;
  if (exterior && !project.rooms.some(r => r.planArea && samePlan(pos, r.planArea)
    && pointInPolygon(pos, roomVertices(r.planArea)))) return true;
  return !to.planArea || pointInPolygon(pos, roomVertices(to.planArea));
}

// Older projects identify floors by name. Keep those labels and every existing placement.
export function normalizeFloors(p: Project) {
  p.floors ??= [];
  for (const room of p.rooms) {
    let floor = roomFloor(p, room) ?? p.floors.find(f => f.name === (room.floor || 'Bez kondygnacji'));
    if (!floor) { floor = { id: crypto.randomUUID(), name: room.floor || 'Bez kondygnacji' }; p.floors.push(floor); }
    room.floorId = floor.id;
    room.floor = floor.name;
  }
  if (!p.floors.length) p.floors.push({ id: crypto.randomUUID(), name: 'Parter' });
  for (const floor of p.floors) {
    if (floor.plan) continue;
    const ids = new Set(p.rooms.filter(r => r.floorId === floor.id).map(r => r.id));
    const placements = [...p.rooms.filter(r => ids.has(r.id)).flatMap(r => [r.planArea, ...r.circuits.map(c => c.placement)]), ...p.points.filter(pt => ids.has(pt.roomId)).map(pt => pt.placement),
      ...(p.homeDevices ?? []).filter(d => d.locationRoomId && ids.has(d.locationRoomId)).map(d => d.placement)]
      .filter(pos => pos && p.attachments.some(a => a.id === pos.documentId && a.mime === 'application/pdf'));
    const first = placements[0];
    if (first && placements.every(pos => samePlan(pos, first))) floor.plan = { documentId: first.documentId, page: first.page };
  }
}

export function floorNameError(p: Project, name: string, id?: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'Podaj nazwę kondygnacji.';
  if (trimmed.length > 100) return 'Nazwa może mieć maksymalnie 100 znaków.';
  if (p.floors?.some(f => f.id !== id && f.name.trim().toLocaleLowerCase('pl') === trimmed.toLocaleLowerCase('pl'))) return 'Taka kondygnacja już istnieje.';
  return '';
}

export function conflictingPlacements(p: Project, roomIds: string[], plan?: FloorPlan, floorId?: string) {
  const ids = new Set(roomIds);
  return p.rooms.filter(r => ids.has(r.id) && r.planArea && !samePlan(r.planArea, plan)).length
    + p.rooms.filter(r => ids.has(r.id)).flatMap(r => r.circuits).filter(c => c.placement && !samePlan(c.placement, plan)).length
    + p.points.filter(pt => ids.has(pt.roomId) && pt.placement && !samePlan(pt.placement, plan)).length
    + (p.homeDevices ?? []).flatMap(d => [...d.accessPoints ?? [], ...d.cameras ?? []]).filter(ap => ap.placement && ap.placement.floorId === floorId && !samePlan(ap.placement, plan)).length
    + (p.homeDevices ?? []).filter(d => d.locationRoomId && ids.has(d.locationRoomId) && d.placement && !samePlan(d.placement, plan)).length;
}

function clearOtherPlacements(p: Project, roomIds: string[], plan?: FloorPlan) {
  const ids = new Set(roomIds);
  p.rooms.forEach(r => {
    if (!ids.has(r.id)) return;
    if (r.planArea && !samePlan(r.planArea, plan)) delete r.planArea;
    r.circuits.forEach(c => { if (c.placement && !samePlan(c.placement, plan)) clearPins(c); });
  });
  p.homeDevices?.forEach(d => {
    if (d.locationRoomId && ids.has(d.locationRoomId) && d.placement && !samePlan(d.placement, plan)) delete d.placement;
  });
  p.points.forEach(pt => { if (ids.has(pt.roomId) && pt.placement && !samePlan(pt.placement, plan)) delete pt.placement; });
}

export function setFloorPlan(p: Project, floorId: string, plan?: FloorPlan) {
  const floor = p.floors?.find(f => f.id === floorId);
  if (!floor || samePlan(floor.plan, plan)) return;
  delete floor.roomsConfirmed;
  clearOtherPlacements(p, p.rooms.filter(r => roomFloor(p, r)?.id === floorId).map(r => r.id), plan);
  for (const d of p.homeDevices ?? []) {
    for (const ap of [...d.accessPoints ?? [], ...d.cameras ?? []]) if (ap.placement?.floorId === floorId && !samePlan(ap.placement, plan)) delete ap.placement;
  }
  if (plan) floor.plan = { ...plan }; else delete floor.plan;
  delete p.planView;
}

export function renameFloor(p: Project, floorId: string, name: string) {
  const floor = p.floors?.find(f => f.id === floorId);
  if (!floor) return;
  p.rooms.forEach(r => { if (roomFloor(p, r)?.id === floorId) { r.floorId = floorId; r.floor = name.trim(); } });
  floor.name = name.trim();
}

export function moveRoomToFloor(p: Project, roomId: string, floorId: string) {
  const room = p.rooms.find(r => r.id === roomId), floor = p.floors?.find(f => f.id === floorId);
  if (!room || !floor || roomFloor(p, room)?.id === floorId) return;
  clearOtherPlacements(p, [roomId], floor.plan);
  room.floorId = floorId;
  room.floor = floor.name;
}

export function planChangeMessage(count: number) {
  return `Zmiana rzutu usunie oznaczenia pomieszczeń, obwodów, czujników, punktów sterowania, AP i kamer z poprzedniego rzutu tej kondygnacji (łącznie ${count}). Pokoje, obwody i funkcje pozostaną. Kontynuować?`;
}

export function roomLabels(p:Project, scope: 'project' | 'floor' = 'project') {
  const groups = new Map<string,Room[]>();
  for (const room of p.rooms) {
    const key = room.name.trim().toLocaleLowerCase('pl');
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key)!.push(room);
  }
  const labels = new Map<string,string>();
  for (const group of groups.values()) {
    const byFloor = new Map<string,Room[]>();
    for (const room of group) {
      const floor = roomFloor(p,room)?.name || room.floor;
      if (!byFloor.has(floor)) byFloor.set(floor,[]);
      byFloor.get(floor)!.push(room);
    }
    for (const [floor,rooms] of byFloor) rooms.forEach((room,i) =>
      labels.set(room.id,[room.name, scope === 'project' && group.length > 1 && floor, rooms.length > 1 && '#' + (i+1)].filter(Boolean).join(' · ')));
  }
  return labels;
}
