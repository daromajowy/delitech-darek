import type { Project, Scene } from './model';

function sceneDefinition({trial, ...definition}: Scene) {
  return definition;
}

// Position, colours and the trial records themselves have no effect on a command.
function receivers(p:Project) {
  const values = new Map<string,unknown>();
  for (const room of p.rooms) for (const circuit of room.circuits)
    values.set(circuit.id, [room.id,circuit.kind,circuit.control]);
  for (const device of p.homeDevices ?? []) for (const channel of device.channels)
    values.set(channel.id,[device.kind,channel.key,channel.access,device.boostMinutes]);
  return values;
}

export function sceneSignature(p: Project, scene: Scene, targets = receivers(p)) {
  return JSON.stringify([p.id,sceneDefinition(scene),scene.actions.map(a => targets.get(a.target))]);
}

// Old projects can include initial values referencing circuits. Invalidate those
// records on edits so removed targets cannot prevent the server from saving.
export function updateSceneTrials(before:Project, after:Project) {
  if (!after.scenes.some(s => s.trial && !s.trial.stale)) return;
  const previous = new Map(before.scenes.map(s => [s.id,s]));
  const oldTargets = receivers(before), newTargets = receivers(after);
  for (const scene of after.scenes) {
    if (!scene.trial || scene.trial.stale) continue;
    const old = previous.get(scene.id);
    if (!old || sceneSignature(before,old,oldTargets) !== sceneSignature(after,scene,newTargets)) {
      scene.trial.stale = true;
      delete scene.trial.initial;
    }
  }
}
