import test from 'node:test';
import assert from 'node:assert/strict';
import { newProject, emptyRoom, targets } from '../src/model';
import { createRoomCircuit } from '../src/circuit-plan';
import { visibleCircuit, visiblePlanGroups, categoryLayer, homeLayer, type Layer } from '../src/installation';
import { defaultInsert, frameControl, inserts, switches, wallOptions } from '../src/wall-set';
import { electricalSymbols } from '../src/electrical-symbols';

test('layer filtering splits network/AV and electrical groups and their shortcuts before placement',()=>{
  const choices=(layer:Layer,space=false)=>visiblePlanGroups([layer],space).flatMap(g=>g[2]);
  assert.deepEqual(choices('KNX'),[]);
  assert.deepEqual(wallOptions(['KNX']),[]);
  assert.deepEqual(choices('Sieć'),['RJ45','Szafa RACK','Trasa teletechniczna']);
  assert.deepEqual(choices('Elektryka',true),['Rozdzielnica','Przyłącze','Przepust']);
  assert.ok(choices('AV').includes('Punkt TV') && !choices('AV').includes('RJ45'));
  assert.equal(categoryLayer('Muzyka i kino'),'AV');
  assert.equal(categoryLayer('Ochrona i dostęp'),'Ochrona');
  assert.equal(homeLayer('monitoring'),'Ochrona');
  assert.equal(homeLayer('wifi'),'Sieć');
  assert.equal(homeLayer('tablet'),'KNX');
  assert.deepEqual(wallOptions(['Sieć','AV']),[frameControl]);
  assert.equal(defaultInsert(['Sieć']),'RJ45');
  assert.equal(defaultInsert(['AV']),'TV / SAT');
});
test('hiding a layer does not remove existing assignments or modify the project',()=>{
  const p=newProject(),r=emptyRoom('Kino');
  p.rooms.push(r);
  const c=createRoomCircuit(r,'Muzyka i kino');
  const frame=createRoomCircuit(r,'Pozostałe',frameControl);
  frame.wallSet!.slots[0].type='RJ45';
  r.circuits.push(c,frame);
  const copy=structuredClone(p);
  assert.ok(visibleCircuit(frame,['Sieć']) && visibleCircuit(frame,['Elektryka']));
  assert.ok(!visibleCircuit(frame,['KNX','AV']));
  assert.ok(!targets(p,['KNX']).some(t=>t.id===c.id));
  assert.ok(targets(p,['AV']).some(t=>t.id===c.id));
  assert.ok(targets(p,['KNX'],c.id).some(t=>t.id===c.id));
  assert.deepEqual(p,copy);
});
test('every insert and switch has a distinct vector symbol for both the screen and PDF',()=>{
  const types=[...inserts,...switches];
  assert.equal(new Set(types.map(s=>electricalSymbols[s])).size,types.length);
  for (const type of types) assert.match(electricalSymbols[type],/^M [MLCZ.0-9 ]+$/);
});
