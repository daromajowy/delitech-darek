import { test } from 'node:test';
import assert from 'node:assert/strict';
import { briefPoint, briefPointGroups } from '../src/brief-point';
import { addControlPoint, emptyRoom, newProject } from '../src/model';

test('a contact has a single label and one list of unresolved specifications', () => {
  const p = newProject(), room = emptyRoom('Salon');
  p.rooms.push(room);
  const point = addControlPoint(p, room.id, undefined, 'window');
  point.name = 'Kontaktron okna';
  const before = structuredClone(p);
  const entry = briefPoint(p, point);
  assert.equal(entry.name, point.name);
  assert.deepEqual(entry.details, ['Czujnik', 'Ręczne pierwszeństwo: tak']);
  assert.deepEqual(entry.pending, ['wykończenie', 'wysokość montażu', 'podłączenie', 'reakcje', 'pozycja na rzucie']);
  assert.deepEqual(p, before);
});

test('named sensors retain the model, wiring, measurements, mounting and file reference', () => {
  const p = newProject(), room = emptyRoom('Salon');
  p.rooms.push(room);
  const point = addControlPoint(p, room.id, undefined, 'multi');
  point.name = 'Nad stołem';
  point.height = 240;
  point.finish = 'Biały';
  p.attachments.push({id:'doc', name:'rzut.pdf', size:3000, mime:'application/pdf'});
  point.placement = {documentId:'doc',page:2,x:0.2,y:0.4};
  point.detector!.manualOverride = false;
  point.detector!.humidity = {direction:'above',threshold:70,hold:30,hysteresis:3,sceneId:'scene',clear:'keep'};
  const entry = briefPoint(p, point);
  assert.equal(entry.name, 'Nad stołem');
  assert.deepEqual(entry.pending, []);
  assert.deepEqual(entry.details, ['Czujnik', point.sensor, 'Wykończenie: Biały', 'Montaż: 240 cm',
    'Podłączenie: Urządzenie KNX', 'Ręczne pierwszeństwo: nie', 'Rzut: rzut.pdf · strona 2', 'Odczyt: Temperatura (°C)']);
  assert.equal(entry.rules[0].channel.rule?.threshold, 70);
});

test('brief follows project floors and room order, preserving point IDs and duplicate room names', () => {
  const p = newProject();
  p.floors = [{id:'ground',name:'Parter'}, {id:'up',name:'Piętro'}];
  const upper = emptyRoom('Hol', 'Piętro'), ground = emptyRoom('Hol', 'Parter');
  const second = emptyRoom('Hol', 'Parter'), spare = emptyRoom('Garaż', 'Parter');
  p.rooms.push(upper, ground, second, spare);
  const a = addControlPoint(p, upper.id);
  const b = addControlPoint(p, second.id);
  const c = addControlPoint(p, ground.id);
  const d = addControlPoint(p, upper.id);
  const before = structuredClone(p);
  assert.deepEqual(briefPointGroups(p).map(g => [g.floor,g.room,g.points.map(pt => pt.id)]), [
    ['Parter','Hol · #1',[c.id]], ['Parter','Hol · #2',[b.id]], ['Piętro','Hol',[a.id,d.id]],
  ]);
  assert.deepEqual(p, before);
});

test('older plans and unassigned points stay in the brief, without empty groups', () => {
  const p = newProject(), room = emptyRoom('Salon', 'Piwnica');
  p.rooms.push(room);
  assert.deepEqual(briefPointGroups(p), []);
  addControlPoint(p, room.id);
  addControlPoint(p, 'removed');
  delete p.floors;
  delete p.rooms[0].floorId;
  assert.deepEqual(briefPointGroups(p).map(g => [g.floor,g.room,g.points.length]), [
    ['Piwnica','Salon',1], ['Bez kondygnacji','Bez przypisania do pomieszczenia',1],
  ]);
});
