import type { HomeDevice } from './home-devices';
import type { Floor, Placement, Project } from './model';
import type { Lens } from './camera-geometry';
import { roomFloor, samePlan } from './floors';
import { pointInPolygon, roomVertices } from './room-geometry';

export type AccessPoint = {
  cabinetId?: string; details?: import('./installation').Details;
  id: string; code: string; name: string; model: string; notes: string;
  placement?: Placement & { floorId: string };
};
export type MonitoringCamera = AccessPoint & Lens;
export type PinSource = { deviceId: string; pinId?: string; kind: 'camera' | 'ap' };
export const isNetwork = (d: HomeDevice) => d.kind === 'wifi' || d.kind === 'lan';
export const accessPoints = (p: Project) => (p.homeDevices ?? []).flatMap(d => d.accessPoints ?? []);
export const cameras = (p: Project) => (p.homeDevices ?? []).flatMap(d => d.cameras ?? []);
export const integrationPins = (d: HomeDevice) => d.kind === 'monitoring' ? d.cameras ?? [] : d.accessPoints ?? [];
export const pinLimit = 250;

function canPlace(p: Project, floor: Floor | undefined, pos: Placement) {
  return !!floor && samePlan(p.floors?.find(f => f.id === floor.id)?.plan, pos)
    && [pos.x,pos.y].every(n => Number.isFinite(n) && n >= 0 && n <= 1);
}

export function putIntegrationPin(p: Project, source: PinSource, floor?: Floor, pos?: Placement, newId?: string) {
  const camera = source.kind === 'camera';
  const device = p.homeDevices?.find(d => d.id === source.deviceId && (camera ? d.kind === 'monitoring' : isNetwork(d)));
  if (!device || (pos && !canPlace(p, floor, pos))) return;
  let pin = integrationPins(device).find(item => item.id === source.pinId);
  if (!source.pinId) {
    const all = camera ? cameras(p) : accessPoints(p);
    if (all.length >= pinLimit) return;
    const counter = camera ? 'nextCameraNumber' : 'nextAccessPointNumber';
    const number = Math.max(1, p[counter] ?? 1, ...all.map(item => Number(item.code.split('-')[1]) + 1));
    if (number >= 1000000) return;
    const code = (camera ? 'K-' : 'AP-') + String(number).padStart(2, '0');
    pin = { id: newId ?? crypto.randomUUID(), code, name: camera ? 'Kamera' : 'Punkt dostępowy', model: '', notes: '' };
    if (camera) {
      const item = { ...pin, direction: 90, fov: 90 };
      (device.cameras ??= []).push(item);
      pin = item;
    } else {
      (device.accessPoints ??= []).push(pin);
    }
    p[counter] = number + 1;
  }
  if (pin && pos && floor) pin.placement = { ...pos, floorId: floor.id };
  return pin;
}

export function putAccessPoint(p: Project, source: { networkId: string; apId?: string }, floor?: Floor, pos?: Placement) {
  return putIntegrationPin(p, { kind:'ap', deviceId:source.networkId, pinId:source.apId }, floor, pos);
}

// A pin belongs to its integration, even outside a room.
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
