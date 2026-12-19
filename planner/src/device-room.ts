import type { Placement, Project, Room } from './model';
import { roomFloor, samePlan } from './floors';
import { pointInPolygon, roomVertices } from './room-geometry';
import { circuitLimit } from './circuit-plan';
import { moveCircuitSceneScope } from './scene-rooms';

export function keepPosition(project: Project, from: Room, to: Room, pos?: Placement) {
  if (!pos) return true;
  const floor = roomFloor(project, to);
  if ((from.floorId ?? from.floor) !== (to.floorId ?? to.floor)) return false;
  if (!samePlan(pos, to.planArea ?? floor?.plan)) return false;
  return !to.planArea || pointInPolygon(pos, roomVertices(to.planArea));
}

// Change ownership in the current draft. IDs are shared with keys, detector
// reactions, home devices and scene actions, so the object must not be copied.
export function moveRoomDevice(project: Project, deviceId: string, fromId: string, toId: string, clearPosition = false) {
  const from = project.rooms.find(r => r.id === fromId);
  const to = project.rooms.find(r => r.id === toId);
  if (!from || !to || from === to) return false;
  const point = project.points.find(pt => pt.id === deviceId && pt.roomId === fromId);
  const index = from.circuits.findIndex(c => c.id === deviceId);
  const device = point ?? from.circuits[index];
  if (!device || (!point && to.circuits.length >= circuitLimit)) return false;
  if (!keepPosition(project, from, to, device.placement)) {
    if (!clearPosition) return false;
    delete device.placement;
  }
  if (point) point.roomId = to.id;
  else {
    const [circuit] = from.circuits.splice(index, 1);
    to.circuits.push(circuit);
    moveCircuitSceneScope(project, circuit.id, from.id, to.id);
  }
  return true;
}
