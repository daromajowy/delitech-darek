import test from 'node:test';
import assert from 'node:assert/strict';
import { changeCircuitControl, circuitChoices, createRoomCircuit, humiditySource, multiSource, offersMulti, resolveCircuitDrop } from '../src/circuit-plan';
import { actionOptions, initialStateOptions, simulate } from '../src/behavior';
import { circuitIcon, presetIcon } from '../src/circuit-catalog';
import { iconMap } from '../src/icons';
import { detectorKinds } from '../src/detector-config';
import { addControlPoint, categories, controls, emptyRoom, newProject, normalizeProject } from '../src/model';

const position = { documentId: 'pdf', page: 1, x: .3, y: .6 };

test('every circuit category offers the full catalog for adding and editing, with an icon for each type', () => {
  const room = emptyRoom('Salon');
  assert.equal(categories.length, 9);
  for (const kind of categories) {
    const choices = circuitChoices(kind);
    assert.deepEqual(new Set(choices), new Set(controls[kind]));
    assert.equal(choices.length, controls[kind].length);
    assert.equal(choices.at(-1), 'Do ustalenia');
    for (const control of choices) {
      assert.ok(Object.hasOwn(iconMap, presetIcon(kind, control)));
      assert.deepEqual(circuitChoices(kind, control), choices);
      const item = createRoomCircuit(room, kind, control);
      assert.equal(item.control, control);
      Object.assign(item, { name: 'Stół', placement: position, planNumber: 8, priority: 'Opcjonalne', spec: 'test' });
      const before = structuredClone(item);
      for (const other of choices) {
        changeCircuitControl(room, item, other);
        assert.deepEqual(item, { ...before, control: other });
      }
    }
  }
});

test('legacy devices are available only in their own editor and integration names follow the chosen tile', () => {
  const kind = 'Energia i ładowanie';
  const legacy = 'Ładowarka samochodu';
  assert.deepEqual(circuitChoices(kind, legacy), [legacy, 'Floorbox', 'Gniazdo blatowe', 'Gniazdo sterowane', 'Do ustalenia']);
  assert.ok(!circuitChoices(kind).includes(legacy));
  const room = emptyRoom('Garaż');
  const first = createRoomCircuit(room, kind, 'Floorbox');
  room.circuits.push(first);
  assert.equal(first.name, 'Floorbox');
  const second = createRoomCircuit(room, kind, 'Do ustalenia');
  room.circuits.push(second);
  changeCircuitControl(room, second, 'Floorbox');
  assert.equal(second.name, 'Floorbox 2');
  changeCircuitControl(room, second, 'Gniazdo sterowane');
  assert.equal(second.name, 'Gniazdo sterowane');
});

test('floorbox switches like a socket and saved energy meters stay non-switchable after reopening', () => {
  const kind = 'Energia i ładowanie', meter = 'Pomiar energii';
  const p = newProject(), room = emptyRoom('Salon');
  p.rooms = [room];
  assert.deepEqual(circuitChoices(kind), ['Floorbox', 'Gniazdo blatowe', 'Gniazdo sterowane', 'Do ustalenia']);
  assert.equal(createRoomCircuit(room, kind, meter).control, 'Do ustalenia');
  const box = createRoomCircuit(room, kind, 'Floorbox');
  const socket = createRoomCircuit(room, kind, 'Gniazdo sterowane');
  const old = { ...createRoomCircuit(room, kind), name: 'Licznik', control: meter, placement: position, planNumber: 8 };
  room.circuits.push(box, socket, old);
  const saved = normalizeProject(p);
  assert.deepEqual(saved.rooms[0].circuits, [box, socket, old]);
  assert.equal(circuitIcon(box), presetIcon(kind, box.control));
  assert.notEqual(circuitIcon(box), circuitIcon(socket));
  assert.deepEqual(circuitChoices(kind, meter), [meter, ...circuitChoices(kind)]);
  assert.ok(!circuitChoices(kind, box.control).includes(meter));
  assert.deepEqual(actionOptions(saved, old.id), ['Do ustalenia']);
  assert.deepEqual(initialStateOptions(old), []);
  for (const scene of [false, true]) assert.deepEqual(actionOptions(saved, box.id, scene), actionOptions(saved, socket.id, scene));
  for (const [action, state] of [['Włącz', 'Włączone'], ['Wyłącz', 'Wyłączone']]) {
    assert.ok(initialStateOptions(box).includes(state));
    const result = simulate(saved, { target: box.id, action });
    assert.deepEqual(result.changed, [box.id]);
    assert.equal(result.values[box.id], state);
  }
});

test('lighting and climate share one multi detector identity, location, limits and room restrictions', () => {
  const p = newProject(), room = emptyRoom('Biuro');
  room.planArea = { ...position, x: .1, y: .1, width: .7, height: .7 };
  p.rooms = [room];
  const pt = addControlPoint(p, room.id, undefined, 'multi');
  assert.equal(pt.name, 'Czujka obecności/klimatu');
  for (const kind of categories) {
    const allowed = kind === 'Oświetlenie' || kind === 'Klimat';
    assert.equal(offersMulti(kind), allowed);
    const fresh = { ...multiSource(room), kind };
    assert.equal('room' in resolveCircuitDrop([room], fresh, room.id, p), allowed);
    assert.equal('room' in resolveCircuitDrop([room], fresh, position, p), allowed);
    if (offersMulti(kind)) {
      const existing = multiSource(room, pt.id, kind);
      assert.deepEqual(resolveCircuitDrop([room], existing, position, p), { room, position });
      assert.ok('error' in resolveCircuitDrop([room], existing, { ...position, page: 2 }, p));
      assert.ok('error' in resolveCircuitDrop([room], multiSource(room, 'unknown', kind), position, p));
      const full = { ...p, points: Array(500).fill(pt) };
      assert.ok('error' in resolveCircuitDrop([room], fresh, position, full));
      assert.ok('room' in resolveCircuitDrop([room], existing, position, full));
    }
  }
  assert.equal(p.points.length, 1);
  assert.equal(room.circuits.length, 0);
  assert.ok('error' in resolveCircuitDrop([room], { ...humiditySource(room), kind: 'Oświetlenie' }, position, p));
});

test('opening earlier projects updates default multi detector labels without changing custom names or rules', () => {
  const p = newProject(), room = emptyRoom('Biuro');
  p.rooms = [room];
  const label = detectorKinds.multi.label;
  const old = 'Czujnik obecności, wilgotności i temperatury';
  addControlPoint(p, room.id, undefined, 'multi');
  addControlPoint(p, room.id, undefined, 'multi');
  const [first, second] = p.points;
  first.name = first.sensor = second.sensor = old;
  first.placement = position;
  first.detector!.humidity = { direction: 'above', threshold: 67, hysteresis: 3, hold: 60, sceneId: 's1', clear: 'keep' };
  second.name = 'Przy oknie';
  const loaded = normalizeProject(p);
  assert.deepEqual(loaded.points, [{...first, name: label, sensor: label}, {...second, sensor: label}]);
  assert.equal(first.name, old);
  assert.deepEqual(normalizeProject(loaded).points, loaded.points);
});
