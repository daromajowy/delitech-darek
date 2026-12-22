import test from 'node:test';
import assert from 'node:assert/strict';
import { addControlPoint, emptyRoom, issues, newCircuit, newPoint, newProject, normalizeProject, newScene } from '../src/model';
import { compareProjects } from '../src/history';
import { sceneSignature, updateSceneTrials } from '../src/scene-trials';
import { guideTasks } from '../src/guide-progress';
import { reviewItems, simulate } from '../src/behavior';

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
  const command = [{target:scene.id,action:'Uruchom scenę'}];
  const result=simulate(p,command,{[light.id]:'Wyłączone'});
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.values[blind.id],'Zamknięcie 63%');
  assert.equal(result.values[light.id],'Wyłączone');
  assert.deepEqual(result.scheduled?.map(e=>[e.seconds,e.value]),[[5,'Włączone'],[13,'Wyłączone']]);
  independent.name='Bez związku';
  assert.equal(sceneSignature(p,scene),signature);
  light.control='Do ustalenia';
  assert.notEqual(sceneSignature(p,scene),signature);
  assert.ok(simulate(p,command).warnings.length);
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

test('previewing scenes neither records results nor applies legacy initial values', () => {
  const p = newProject(), room=emptyRoom('Hol'), light=newCircuit('Oświetlenie');
  p.rooms.push(room);
  room.circuits.push(light);
  const a=newScene(), b=newScene();
  p.scenes.push(a,b);
  for (const scene of [a,b]) scene.actions.push({id:scene.id+'a',target:light.id,action:'Włącz',delaySeconds:5});
  const original=normalizeProject(p);
  const old=normalizeProject(JSON.parse(JSON.stringify(original)));
  old.scenes[0].trial={testedAt:100,ok:true,initial:[[light.id,'Wyłączone']]};
  assert.deepEqual(compareProjects(original,old),[]);
  const before=structuredClone(old);
  for (const scene of old.scenes) {
    const preview=simulate(old,[{target:scene.id, action:'Uruchom scenę'}]);
    assert.deepEqual(preview.values,{});
    assert.equal(preview.scheduled?.[0].seconds,5);
  }
  assert.deepEqual(old,before);
  old.scenes[0].actions[0].delaySeconds=15;
  updateSceneTrials(before,old);
  assert.deepEqual(old.scenes[0].trial,{testedAt:100,ok:true,stale:true});
  assert.equal(old.scenes[1].trial,undefined);
  assert.equal(compareProjects(before,old).length,1);
});
