import { findCircuit, initialStateOptions, simulate, type SimState } from './behavior';
import { homePort } from './home-devices';
import type { Project, Scene } from './model';

export function sceneDefinition({trial, ...definition}: Scene) {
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

// Invalidate on edit, not on reload. No serialized copy of the scene is needed.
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

export function trialStatus(scene:Scene) {
  if (!scene.trial) return 'Bez próby';
  if (scene.trial.stale) return 'Do ponownego testu';
  return scene.trial.ok ? 'Bez uwag' : 'Z uwagami';
}

export function sceneTrial(p:Project, scene:Scene, initial:SimState = {}) {
  const result = simulate(p, [{target:scene.id, action:'Uruchom scenę'}], initial);
  const events = [
    ...result.changed.map(target => ({target,seconds:0,value:result.values[target]})),
    ...(result.scheduled ?? []),
  ];
  const targets = [...new Set(events.map(e => e.target))].map(id => {
    const room = p.rooms.find(r => r.circuits.some(c => c.id === id));
    const circuit = findCircuit(p,id);
    return {id, label: circuit ? [room?.name, room?.floor, circuit.name].filter(Boolean).join(' · ')
      : homePort(p,id)?.label || 'Urządzenie', options: circuit ? initialStateOptions(circuit) : []};
  });
  const values = {...initial};
  const timeline = events.map(e => {
    const before = values[e.target] || 'Nieznany';
    values[e.target] = e.value;
    return {...e,before,label:targets.find(t => t.id === e.target)!.label};
  });
  return {targets,timeline,warnings:result.warnings,ok:!!events.length && !result.warnings.length};
}

export type RunTrials = (ids:string[], initial?:SimState) => void;

export function recordTrials(p:Project, ids:string[], initial:SimState, testedAt:number) {
  const selected = new Set(ids);
  for (const scene of p.scenes) {
    if (!selected.has(scene.id)) continue;
    const trial = sceneTrial(p,scene,initial);
    const values: [string,string][] = [];
    for (const {id} of trial.targets) if (initial[id]) values.push([id,initial[id]]);
    scene.trial = {testedAt,ok:trial.ok,...(values.length ? {initial:values} : {})};
  }
}
