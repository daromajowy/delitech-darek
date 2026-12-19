import type { HomeDevice } from './home-devices';
import type { Floor, Placement, Project } from './model';
import { roomFloor, samePlan } from './floors';
import { pointInPolygon, roomVertices } from './room-geometry';

export type AccessPoint = {
  id: string; code: string; name: string; model: string; notes: string;
  placement?: Placement & { floorId: string };
};
export type APSource = { networkId: string; apId?: string };
export const isNetwork = (d: HomeDevice) => d.kind === 'wifi' || d.kind === 'lan';
export const accessPoints = (p: Project) => (p.homeDevices ?? []).flatMap(d => d.accessPoints ?? []);
export const accessPointLimit = 250;

export function putAccessPoint(p: Project, source: APSource, floor?: Floor, pos?: Placement) {
  const network = p.homeDevices?.find(d => d.id === source.networkId && isNetwork(d));
  if (!network) return;
  if (pos && (!floor || !samePlan(p.floors?.find(f => f.id === floor.id)?.plan, pos)
    || ![pos.x,pos.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1))) return;
  let ap = network.accessPoints?.find(a => a.id === source.apId);
  if (!source.apId) {
    const all = accessPoints(p);
    if (all.length >= accessPointLimit) return;
    const number = Math.max(1, p.nextAccessPointNumber ?? 1, ...all.map(a => Number(a.code.slice(3)) + 1));
    ap = { id: crypto.randomUUID(), code: 'AP-' + String(number).padStart(2, '0'), name: 'Punkt dostępowy', model: '', notes: '' };
    (network.accessPoints ??= []).push(ap);
    p.nextAccessPointNumber = number + 1;
  }
  if (ap && pos && floor) ap.placement = { ...pos, floorId: floor.id };
  return ap;
}

// Room outlines are optional. A pin belongs to its network and plan even outside a room.
export function accessPointRoom(p: Project, ap: AccessPoint) {
  const pos = ap.placement;
  if (!pos) return;
  const rooms = p.rooms.filter(r => roomFloor(p, r)?.id === pos.floorId && r.planArea && samePlan(r.planArea, pos)
    && pointInPolygon(pos, roomVertices(r.planArea)));
  return rooms.length === 1 ? rooms[0] : undefined;
}

export function accessPointLocation(p: Project, ap: AccessPoint) {
  const pos = ap.placement;
  if (!pos) return 'Bez pozycji na rzucie';
  return [p.floors?.find(f => f.id === pos.floorId)?.name, accessPointRoom(p, ap)?.name, 'str. ' + pos.page].filter(Boolean).join(' · ');
}
