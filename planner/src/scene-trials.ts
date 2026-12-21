import { findCircuit, initialStateOptions, simulate, type SimState } from './behavior';
import { homePort } from './home-devices';
import type { Project, Scene } from './model';

// Keep only the dependencies reachable from this scene. A change to a different
// receiver or an unrelated scene must not invalidate an already checked result.
export function sceneSignature(p: Project, scene: Scene) {
  const visited = new Set<string>();
  const entries: unknown[] = [p.id];
  const pending = [scene.id];
  while (pending.length) {
    const id = pending.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const nested = p.scenes.find(s => s.id === id);
    if (nested) {
      entries.push(nested);
      pending.push(...nested.actions.map(a => a.target));
    } else {
      const room = p.rooms.find(r => r.circuits.some(c => c.id === id));
      const port = room ? undefined : homePort(p,id);
      entries.push([room?.name, room?.floor, room?.circuits.find(c => c.id === id), port?.device, port?.channel]);
    }
  }
  return JSON.stringify(entries);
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

export type TrialLog = Map<string,{signature:string;ok:boolean}>;
export function recordTrial(log:TrialLog,p:Project,scene:Scene,ok:boolean) {
  log.set(scene.id, {signature:sceneSignature(p,scene),ok});
}
