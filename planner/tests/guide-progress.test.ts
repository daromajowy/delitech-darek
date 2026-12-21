import test from 'node:test';
import assert from 'node:assert/strict';
import { guideTasks } from '../src/guide-progress';
import { addControlPoint, emptyRoom, newCircuit, newPoint, newProject, newScene, type Project } from '../src/model';
import { addHomeDevice } from '../src/home-devices';
import { newDetectorRule } from '../src/detector-config';

const plan = { documentId: 'pdf', page: 1 };
const pin = { ...plan, x: .25, y: .25 };
const outline = { ...pin, width: .5, height: .5 };
const progress = (p: Project, step: number, withoutPdf = false) =>
  guideTasks(p, step, {}, withoutPdf).map(({ done, total }) => [done, total]);

function fixture() {
  const p = newProject(), room = emptyRoom('Salon');
  const light = { ...newCircuit('Oświetlenie'), name: 'Lampa' };
  room.circuits.push(light);
  p.rooms.push(room);
  return { p, room, light };
}

test('space distinguishes assigned plans from attachments and supports working without a PDF', () => {
  const p = newProject();
  p.attachments = [{ id: 'pdf', name: 'Opis.pdf', mime: 'application/pdf', size: 12 }];
  const empty = progress(p, 0);
  assert.equal(empty.length, 5);
  assert.ok(empty.every(([done, total]) => done === 0 && total > 0));
  assert.deepEqual(progress(p, 0, true), [[0, 1], [0, 1]]);
  p.rooms.push(emptyRoom());
  assert.deepEqual(progress(p, 0), [[1, 1], [0, 1]]);
  p.rooms[0].name = 'Salon';
  assert.deepEqual(progress(p, 0), [[1, 1], [1, 1]]);
});

test('space counts empty planned floors, wrong pages and confirmations independently', () => {
  const { p, room } = fixture();
  const upstairs = { ...plan, page: 2 };
  p.floors = [{ id: 'a', name: 'Parter', plan, roomsConfirmed: true },
    { id: 'b', name: 'Piętro', plan: upstairs }, { id: 'c', name: 'Ogród' }];
  room.planArea = outline;
  assert.deepEqual(progress(p, 0), [[1, 1], [1, 2], [1, 1], [1, 2], [1, 2]]);
  const bedroom = { ...emptyRoom('Sypialnia', 'Piętro'), planArea: outline };
  p.rooms.push(bedroom);
  assert.deepEqual(progress(p, 0), [[1, 1], [2, 2], [2, 2], [1, 2], [1, 2]]);
  bedroom.planArea = { ...outline, ...upstairs };
  assert.deepEqual(progress(p, 0).slice(-2), [[2, 2], [1, 2]]);
  p.floors[1].roomsConfirmed = true;
  assert.deepEqual(progress(p, 0).at(-1), [2, 2]);
  bedroom.name = '';
  assert.deepEqual(progress(p, 0).at(-1), [1, 2]);
});

test('functions track configuration, optional placement and actual scene actions separately', () => {
  const { p, light } = fixture();
  assert.deepEqual(progress(p, 1), [[1, 1], [1, 1], [0, 1], [0, 1]]);
  light.name = ' ';
  assert.deepEqual(progress(p, 1)[1], [0, 1]);
  light.name = 'Lampa';
  light.control = 'Do ustalenia';
  assert.deepEqual(progress(p, 1)[1], [0, 1]);
  light.control = 'Włącz / wyłącz';
  p.floors = [{ id: 'a', name: 'Parter', plan }];
  assert.deepEqual(progress(p, 1)[2], [0, 1]);
  light.placement = pin;
  const scene = newScene();
  p.scenes.push(scene);
  assert.deepEqual(progress(p, 1), [[1, 1], [1, 1], [1, 1], [1, 1], [0, 1]]);
  scene.actions.push({ id: 'first', target: light.id, action: 'Do ustalenia' });
  assert.deepEqual(progress(p, 1).at(-1), [0, 1]);
  scene.actions[0].action = 'Wyłącz';
  assert.deepEqual(progress(p, 1).at(-1), [1, 1]);
  p.scenes.push(newScene());
  assert.deepEqual(progress(p, 1).at(-1), [1, 2]);
});

test('a detector or read-only integration counts without a writable circuit, scene or floor plan', () => {
  const p = newProject(), room = emptyRoom('Kuchnia');
  p.rooms.push(room);
  addControlPoint(p, room.id, undefined, 'presence');
  assert.deepEqual(progress(p, 1), [[1, 1], [1, 1]]);
  const home = newProject(), alarm = addHomeDevice(home, 'alarm');
  alarm.channels[0].access = 'read';
  assert.deepEqual(progress(home, 1), [[1, 1], [1, 1]]);
});

test('controls count a point only when every key has assignments or is explicitly reserved', () => {
  const { p, room, light } = fixture();
  const first = newPoint(room.id), second = newPoint(room.id);
  p.points.push(first, second);
  assert.deepEqual(progress(p, 2).slice(-2), [[0, 2], [0, 2]]);
  first.bindings[0].hold = { target: light.id, action: 'Do ustalenia' };
  assert.deepEqual(progress(p, 2).slice(-2), [[0, 2], [0, 2]]);
  first.bindings[0].target = light.id;
  first.bindings[1].target = light.id;
  first.bindings.slice(2).forEach(b=>b.reserved=true);
  second.bindings.slice(1).forEach(b=>b.reserved=true);
  assert.deepEqual(progress(p, 2).slice(-2), [[1, 2], [0, 2]]);
  first.bindings[0].hold.action = 'Włącz';
  assert.deepEqual(progress(p, 2).slice(-2), [[1, 2], [1, 2]]);
  const lamp = { ...newCircuit('Oświetlenie'), name: 'Kinkiet' };
  room.circuits.push(lamp);
  second.bindings[0].target = light.id;
  second.bindings[0].extra = [{ target: lamp.id, action: 'Do ustalenia' }];
  assert.deepEqual(progress(p, 2).slice(-2), [[2, 2], [1, 2]]);
  second.bindings[0].extra[0].action = 'Wyłącz';
  assert.deepEqual(progress(p, 2).slice(-2), [[2, 2], [2, 2]]);
  p.floors = [{ id: 'a', name: 'Parter', plan }];
  first.placement = pin;
  assert.equal(progress(p, 2).length, 4);
  assert.deepEqual(progress(p, 2)[1], [1, 2]);
});

test('a scene target needs a working action and cannot complete itself by recursion', () => {
  const { p, room, light } = fixture();
  const scene = newScene(), point = newPoint(room.id);
  p.scenes.push(scene);
  p.points.push(point);
  const launch = { target: scene.id, action: 'Uruchom scenę' };
  Object.assign(point.bindings[0], launch);
  point.bindings.slice(1).forEach(b=>b.reserved=true);
  assert.deepEqual(progress(p, 2).slice(-2), [[1, 1], [0, 1]]);
  scene.actions.push({ id: 'loop', ...launch });
  assert.deepEqual(progress(p, 1).at(-1), [0, 1]);
  assert.deepEqual(progress(p, 2).at(-1), [0, 1]);
  scene.actions = [{ id: 'lamp', target: light.id, action: 'Włącz' }];
  assert.deepEqual(progress(p, 2).at(-1), [1, 1]);
});

test('detector actions and climate readings both contribute to control progress', () => {
  const { p, room, light } = fixture();
  const sensor = addControlPoint(p, room.id, undefined, 'presence');
  const rule = newDetectorRule('detected');
  sensor.detector!.rules.push(rule);
  assert.deepEqual(progress(p, 2).slice(-2), [[0, 1], [0, 1]]);
  rule.actions[0].target = light.id;
  rule.actions[0].action = 'Włącz';
  assert.deepEqual(progress(p, 2).slice(-2), [[1, 1], [1, 1]]);
  const multi = addControlPoint(p, room.id, undefined, 'multi');
  const fan = addHomeDevice(p, 'ventilation');
  const mode = fan.channels.find(c => c.key === 'mode')!;
  mode.access = 'write';
  multi.detector!.humidity = { direction: 'above', threshold: 70, hysteresis: 3, hold: 60,
    sceneId: '', clear: 'keep', command: { target: mode.id, action: 'Przewietrzanie' } };
  assert.deepEqual(progress(p, 2).slice(-2), [[2, 2], [2, 2]]);
  mode.access = 'off';
  assert.deepEqual(progress(p, 2).at(-1), [1, 2]);
});

test('a simulation only counts the two views when a PDF is available', () => {
  const { p } = fixture();
  const tried = { trial: true, diagram: true };
  assert.deepEqual(guideTasks(p, 3, tried).map(t => t.done), [1, 0]);
  p.attachments = [{ id: 'pdf', name: 'Rzut.pdf', mime: 'application/pdf', size: 12 }];
  assert.deepEqual(guideTasks(p, 3, { ...tried, results: true }).map(t => t.done), [1, 1, 0]);
  assert.deepEqual(guideTasks(p, 3, { ...tried, plan: true }).map(t => t.done), [1, 0, 1]);
});

test('opening documentation and generating a file are independent of simulation progress', () => {
  const { p } = fixture();
  const activity = { trial: true, results: true, documentation: true };
  assert.deepEqual(guideTasks(p, 4, activity).map(t => t.done), [1, 0]);
  assert.deepEqual(guideTasks(p, 4, { ...activity, file: true }).map(t => t.done), [1, 1]);
  assert.deepEqual(guideTasks(p, 4).map(t => t.done), [0, 0]);
});
