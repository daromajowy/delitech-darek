import test from 'node:test';
import assert from 'node:assert/strict';
import { addControlPoint, emptyRoom, issues, newCircuit, newPoint, newProject, normalizeProject, newScene } from '../src/model';
import { compareProjects } from '../src/history';
import { sceneSignature, sceneTrial, recordTrials, updateSceneTrials, trialStatus } from '../src/scene-trials';
import { guideTasks } from '../src/guide-progress';
import { reviewItems } from '../src/behavior';

test('same names on different storeys retain both issues and point at the correct room', () => {
  const p = newProject(), a = emptyRoom('Salon'), b = emptyRoom('Salon','Piętro');
  p.rooms.push(a,b);
  assert.deepEqual(issues(p).filter(s=>s.includes('powierzchnia')),['Salon · Parter: powierzchnia','Salon · Piętro: powierzchnia']);
  addControlPoint(p,b.id,undefined,'window');
  assert.deepEqual(reviewItems(p).filter(i=>i.label.includes('zakres funkcji')).map(i=>i.roomId),[a.id]);
});

test('missing pin, explicit off-plan exception and unused keys are distinguished', () => {
  const p = newProject(), room=emptyRoom('Hol'), c=newCircuit('Oświetlenie');
  p.floors=[{id:'floor',name:'Parter',plan:{documentId:'pdf',page:1}}];
  p.rooms.push(room);room.circuits.push(c);
  assert.ok(reviewItems(p).some(i=>i.circuitId===c.id && i.label.includes('wskaż')));
  c.offPlan=true;
  assert.ok(!reviewItems(p).some(i=>i.circuitId===c.id && i.label.includes('wskaż')));
  assert.ok(!guideTasks(p,1).some(t=>t.label.includes('położenie')));
  const pt = newPoint(room.id);p.points.push(pt);
  pt.bindings[0].target=c.id;
  assert.equal(issues(p).filter(s=>s.includes('Wybierz obwód')).length,3);
  assert.equal(guideTasks(p,2).at(-1)?.done,0);
  pt.bindings.slice(1).forEach(b=>b.reserved=true);
  assert.equal(issues(p).filter(s=>s.includes('Wybierz obwód')).length,0);
  assert.equal(guideTasks(p,2).at(-1)?.done,1);
});

test('scene timeline respects delays, initial values and only related changes invalidate results', () => {
  const p = newProject(), room=emptyRoom('Hol'), light=newCircuit('Oświetlenie');
  const blind={...newCircuit('Osłony'),control:'Żaluzje z lamelami'};
  p.rooms.push(room);room.circuits.push(light,blind);
  const scene=newScene(), independent=newScene();
  p.scenes.push(scene,independent);
  scene.actions.push({id:'a',target:light.id,action:'Włącz',delaySeconds:5,offAfterSeconds:8},
    {id:'b',target:blind.id,action:'Zamknij na 63%'});
  const signature=sceneSignature(p,scene);
  const result=sceneTrial(p,scene,{[light.id]:'Wyłączone'});
  assert.equal(result.ok,true);
  assert.deepEqual(result.timeline.map(e=>[e.seconds,e.before,e.value]),[[0,'Nieznany','Zamknięcie 63%'],[5,'Wyłączone','Włączone'],[13,'Włączone','Wyłączone']]);
  independent.name='Bez związku';
  assert.equal(sceneSignature(p,scene),signature);
  light.control='Do ustalenia';
  assert.notEqual(sceneSignature(p,scene),signature);
  assert.equal(sceneTrial(p,scene).ok,false);
});

test('project comparison highlights configuration changes and omits embedded image contents', () => {
  const p=newProject(), room=emptyRoom('Salon');
  room.circuits.push(newCircuit('Oświetlenie'));
  p.rooms.push(room);
  const next=structuredClone(p);
  next.revision++;
  next.studioLogo='data:image/png;base64,abc';
  next.rooms[0].circuits[0].spec='LED';
  const lines=compareProjects(p,next);
  assert.equal(lines.length,2);
  assert.ok(lines.some(l=>l.includes('parametry')));
  assert.ok(!lines.join().includes('base64'));
});

test('saved trials remain independent across edits, warnings, retests and reloading', () => {
  const p = newProject(), room=emptyRoom('Hol'), light=newCircuit('Oświetlenie');
  p.rooms.push(room);
  room.circuits.push(light);
  const a=newScene(), b=newScene(), c=newScene();
  p.scenes.push(a,b,c);
  for (const scene of [a,b]) scene.actions.push({id:scene.id+'a',target:light.id,action:'Włącz'});
  recordTrials(p,[a.id,b.id,c.id],{[light.id]:'Wyłączone',other:'Pominięte'},100);
  const next=normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(next.scenes.map(trialStatus),['Bez uwag','Bez uwag','Z uwagami']);
  assert.deepEqual(next.scenes[0].trial?.initial,[[light.id,'Wyłączone']]);
  next.scenes[0].actions[0].delaySeconds=15;
  updateSceneTrials(p,next);
  assert.deepEqual(next.scenes.map(trialStatus),['Do ponownego testu','Bez uwag','Z uwagami']);
  assert.equal(next.scenes[0].trial?.initial,undefined);
  const retest=structuredClone(next);
  recordTrials(retest,[a.id],{},200);
  updateSceneTrials(next,retest);
  assert.deepEqual(retest.scenes.map(s=>s.trial?.testedAt),[200,100,100]);
  assert.deepEqual(retest.scenes.map(trialStatus),['Bez uwag','Bez uwag','Z uwagami']);
  const renamed=structuredClone(retest);
  renamed.scenes[1].name='Zmiana';
  updateSceneTrials(retest,renamed);
  assert.deepEqual(renamed.scenes.map(trialStatus),['Bez uwag','Do ponownego testu','Z uwagami']);
});
