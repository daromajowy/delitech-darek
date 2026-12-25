import test from 'node:test';
import assert from 'node:assert/strict';
import { exampleProject, newCircuit, normalizeProject, selectSensor, uid } from '../src/model';
import { simulate } from '../src/behavior';
import { addHomeDevice, homePorts } from '../src/home-devices';
import { isSmartControl } from '../src/sensor-layout';
import { smartRows, smartScale } from '../src/smart-control';

function fixture() {
  const project = exampleProject(), point = project.points[0];
  selectSensor(point, 'JUNG Smart Control 5″');
  return { project, point, circuits: project.rooms[0].circuits };
}

test('Smart Control preserves the display labels, slots and real dimmer values across saves', () => {
  const { project, point } = fixture();
  Object.assign(point.bindings[1], { label: 'Nad stołem', action: '37%' });
  const restored = normalizeProject(JSON.parse(JSON.stringify(project)));
  const panel = restored.points[0], rows = smartRows(restored, panel);
  assert.ok(isSmartControl(panel));
  assert.deepEqual(rows.map(row => row.id), point.bindings.map(key => key.id));
  assert.equal(rows[0].scale, undefined);
  assert.equal(rows[1].name, 'Nad stołem');
  assert.equal(rows[1].scale?.value, 37);
  assert.equal(rows[2].scale?.value, undefined);
  assert.equal(rows[3].group, 'Sceny');
  assert.match(rows[3].name, /Kino/);
  assert.equal(rows[3].scale, undefined);
  selectSensor(panel, 'JUNG LS TOUCH');
  assert.ok(!isSmartControl(panel));
});

test('Smart Control reads simulated scene results without rewriting any binding', () => {
  const { project, point, circuits } = fixture();
  point.bindings.push({ id: uid(), target: circuits[4].id, action: 'Otwórz / stop' });
  const before = structuredClone(point);
  const scene = point.bindings[3];
  const states = simulate(project, { target: scene.target, action: scene.action }).values;
  const rows = smartRows(project, point, states);
  assert.equal(rows[1].scale?.value, 0);
  assert.equal(rows[2].scale?.value, 20);
  assert.equal(rows.at(-1)?.scale?.value, 100);
  assert.equal(smartRows(project, point).at(-1)?.scale?.value, undefined);
  assert.deepEqual(point, before);
});

test('Smart Control uses the actual ranges and distinguishes position, extension, setpoint and fan speed', () => {
  const blind = { ...newCircuit('Osłony'), control: 'Żaluzje z lamelami' };
  const awning = { ...blind, control: 'Markiza' };
  const heat = { ...newCircuit('Klimat'), control: 'Sterowanie temperaturą' };
  assert.equal(smartScale(blind, 'Zamknięcie 63% · Lamele 40°')?.value, 63);
  assert.equal(smartScale(blind, 'Otwarte')?.value, 0);
  assert.equal(smartScale(awning, 'Otwarte')?.value, 100);
  assert.equal(smartScale(awning, 'Wysunięcie 67%')?.value, 67);
  assert.equal(smartScale(awning, 'Zamknij / stop')?.value, undefined);
  assert.equal(smartScale(heat, '22°C')?.value, 22);
  assert.equal(smartScale(heat, 'Temperatura +1°C')?.value, undefined);
  const fan = smartScale({ ...heat, control: 'Wentylacja' }, 'Bieg 2');
  assert.deepEqual([fan?.min, fan?.value, fan?.max, fan?.format(3)], [1, 2, 3, 'Bieg 3']);
  for (const control of ['DALI', 'Ściemnianie', 'RGBW']) {
    const lamp = { ...newCircuit('Oświetlenie'), control };
    assert.equal(smartScale(lamp, '87%')?.value, 87);
    assert.equal(smartScale(lamp, 'Wyłączone')?.value, 0);
    assert.equal(smartScale(lamp, 'Włącz / wyłącz')?.value, undefined);
  }
});

test('Smart Control keeps combined actions, hold, unassigned slots, reserve and device channels distinct', () => {
  const { project, point, circuits } = fixture();
  addHomeDevice(project, 'ac');
  const port = homePorts(project).find(p => p.field.commands?.length)!;
  port.channel.access = 'write';
  point.bindings = [
    { id: uid(), target: circuits[1].id, action: '73%', extra: [{ target: circuits[2].id, action: '56%' }],
      hold: { target: circuits[0].id, action: 'Wyłącz' } },
    { id: uid(), target: '', action: 'Do ustalenia', reserved: true },
    { id: uid(), target: '', action: 'Do ustalenia' },
    { id: uid(), target: '', action: 'Do ustalenia', hold: { target: circuits[1].id, action: 'Rozjaśnij' } },
    { id: uid(), target: port.id, action: port.field.commands![0] },
  ];
  const [group, reserve, free, long, channel] = smartRows(project, point);
  assert.equal(group.scale, undefined);
  assert.equal(group.tap.length, 2);
  assert.match(group.hold[0], /Wyłącz/);
  assert.equal(reserve.name, 'Rezerwa');
  assert.ok(!reserve.free && free.free);
  assert.ok(!long.free && !long.scale);
  assert.equal(long.name, circuits[1].name);
  assert.equal(channel.name, port.label);
  assert.equal(channel.status, port.field.commands![0]);
});
