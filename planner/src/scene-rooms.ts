import { coverage, homePorts, projectWide } from './home-devices';
import type { Binding, Project, Scene } from './model';

export const actionRoomId = (project: Project, action: Pick<Binding, 'target'>) =>
  project.rooms.find(room => room.circuits.some(circuit => circuit.id === action.target))?.id;

// Older scenes may name one room but already contain actions from several rooms.
// Derive their visible scope without rewriting the saved scene or its actions.
export function sceneRoomIds(project: Project, scene: Scene): string[] {
  const ids = new Set([
    ...(scene.roomIds ?? (scene.roomId ? [scene.roomId] : [])),
  ]);
  const targets = new Set(scene.actions.map(action => action.target));
  return project.rooms.filter(room => ids.has(room.id) || room.circuits.some(c => targets.has(c.id))).map(room => room.id);
}

export function affectedRoomIds(project: Project, scene: Scene): string[] {
  const ids = new Set(sceneRoomIds(project, scene));
  const actions = new Set(scene.actions.map(a => a.target));
  for (const port of homePorts(project)) if (actions.has(port.id)) coverage(port.device).forEach(id => ids.add(id));
  return project.rooms.filter(r => ids.has(r.id)).map(r => r.id);
}

export function sceneRoomsLabel(project: Project, scene: Scene, empty = 'Pomieszczenia do wyboru'): string {
  return affectedRoomIds(project, scene).map(id => {
    const room = project.rooms.find(r => r.id === id)!;
    return project.rooms.filter(r => r.name === room.name).length > 1 ? `${room.name} (${room.floor})` : room.name;
  }).join(', ') || (homePorts(project).some(port => projectWide(port.device) && scene.actions.some(a => a.target === port.id))
    ? 'Integracje projektu' : empty);
}

// Keep the ordinal with the scene name even when the name itself contains " · ".
const numberedName = (scene: Scene, index: number) => `${scene.name} (${index + 1})`;
export function sceneHeading(project: Project, scene: Scene) {
  const group = project.scenes.filter(s => s.name === scene.name);
  const index = group.findIndex(s => s.id === scene.id);
  return group.length > 1 && index >= 0 ? numberedName(scene, index) : scene.name;
}

export function sceneChoiceLabels(project: Project): Map<string, string> {
  const byName = new Map<string, Scene[]>();
  for (const scene of project.scenes) {
    const group = byName.get(scene.name);
    if (group) group.push(scene);
    else byName.set(scene.name, [scene]);
  }
  const labels = new Map<string, string>();
  for (const group of byName.values()) {
    group.forEach((scene, i) => labels.set(scene.id, group.length === 1 ? scene.name
      : `${numberedName(scene, i)} · ${sceneRoomsLabel(project, scene)}`));
  }
  return labels;
}

function setRooms(scene: Scene, ids: string[]) {
  scene.roomIds = ids;
  // Keep the old field compatible with existing integrations and older clients.
  if (ids.length) scene.roomId = ids[0]; else delete scene.roomId;
}

// Run after changing the circuit owner. Keep rooms still served by another
// action, explicit whole-house scopes and all unrelated room choices.
export function moveCircuitSceneScope(project: Project, circuitId: string, from: string, to: string) {
  for (const scene of project.scenes) {
    if (!scene.actions.some(a => a.target === circuitId)) continue;
    const ids = scene.roomIds ?? (scene.roomId ? [scene.roomId] : []);
    if (!ids.includes(from) || ids.length === project.rooms.length) continue;
    const stillUsed = affectedRoomIds(project, { ...scene, roomId: undefined, roomIds: [] }).includes(from);
    // While both rooms are used, sceneRoomIds already derives the destination
    // from its actions. Don't turn those implicit rooms into a whole-house choice.
    if (!stillUsed) setRooms(scene, [...new Set(ids.map(id => id === from ? to : id))]);
  }
}

export function addSceneRoom(project: Project, scene: Scene, roomId: string): void {
  if (!project.rooms.some(room => room.id === roomId)) return;
  setRooms(scene, [...new Set([...sceneRoomIds(project, scene), roomId])]);
}

export function addAllSceneRooms(project: Project, scene: Scene): void {
  if (!project.rooms.length) return;
  setRooms(scene, [...new Set([...sceneRoomIds(project, scene), ...project.rooms.map(room => room.id)])]);
}

// The editor requests confirmation before removing a room with actions.
export function removeSceneRoom(project: Project, scene: Scene, roomId: string): void {
  const remaining = sceneRoomIds(project, scene).filter(id => id !== roomId);
  scene.actions = scene.actions.filter(action => actionRoomId(project, action) !== roomId);
  setRooms(scene, remaining);
}

export function forgetSceneRoom(scene: Scene, roomId: string): void {
  if (scene.roomIds) scene.roomIds = scene.roomIds.filter(id => id !== roomId);
  if (scene.roomId === roomId) {
    if (scene.roomIds?.length) scene.roomId = scene.roomIds[0]; else delete scene.roomId;
  }
}
