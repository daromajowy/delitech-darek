import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { addControlPoint, emptyRoom, newCircuit, newProject, newScene, normalizeProject, removeTargets } from '../src/model';
import { actionOptions, actionProblem, resolveKeyCommands, simulate } from '../src/behavior';
import { simulateDetector, simulateManual } from '../src/detector-behavior';
import { newDetectorRule, lockShades } from '../src/detector-config';
import { addSceneRoom, removeSceneRoom, sceneRoomIds } from '../src/scene-rooms';
import { changeCircuitControl } from '../src/circuit-plan';
import { updateSceneTrials } from '../src/scene-trials';
import { actionDescription, advanceLights, tiltOnly } from '../src/scene-timing';
import { orbitModel, orbitOptions } from '../src/orbit-model';
import { projectAgreements } from '../src/agreements';
import { buildXlsx } from '../src/exports';

function fixture() {
  const p = newProject(), room = emptyRoom('Salon'), other = emptyRoom('Hol');
  const light = {...newCircuit('Oświetlenie'), name: 'Sufit', control: 'Ściemnianie'};
  const second = {...newCircuit('Oświetlenie'), name: 'Kinkiet'};
  const blind = {...newCircuit('Osłony'), name: 'Okno', control: 'Żaluzje z lamelami'};
  room.circuits.push(light, blind);
  other.circuits.push(second);
  p.rooms.push(room, other);
  const scene = newScene();
  scene.actions = [
    {id: 'dim', target: light.id, action: '37%', delaySeconds: 10, offAfterSeconds: 30},
    {id: 'close', target: blind.id, action: 'Zamknij na 63%'},
    {id: 'off', target: second.id, action: 'Wyłącz', delaySeconds: 25},
  ];
  p.scenes.push(scene);
  const start = { target: scene.id, action: 'Uruchom scenę' };
  return {p, scene, light, blind, second, room, other, start};
}

test('scene delays preserve the starting state and the duration starts at switch-on', () => {
  const {p, start, light, second, blind} = fixture();
  const initial = { [second.id]: 'Włączone', [light.id]: 'Wyłączone' };
  const run = simulate(p, start, initial);
  assert.deepEqual(run.warnings, []);
  assert.deepEqual(run.changed, [blind.id]);
  assert.equal(run.values[blind.id], 'Zamknięcie 63%');
  assert.equal(advanceLights(run, 9).values[light.id], 'Wyłączone');
  const on = advanceLights(run, 10);
  assert.equal(on.values[light.id], '37%');
  assert.equal(on.values[second.id], 'Włączone');
  assert.equal(advanceLights(on, 15).values[second.id], 'Wyłączone');
  assert.equal(advanceLights(on, 29).values[light.id], '37%');
  const end = advanceLights(on, 30);
  assert.equal(end.values[light.id], 'Wyłączone');
  assert.equal(end.scheduled, undefined);
  assert.equal(run.scheduled?.[0].seconds, 10);
  assert.deepEqual(advanceLights(run, 40), end);
});

test('simultaneous commands detect timing conflicts, later overrides cancel only their own timer', () => {
  const {p, start, light, second} = fixture();
  const direct = {target: light.id, action: '37%'};
  assert.equal(resolveKeyCommands(p, [start, direct]).conflicts.length, 1);
  const run = simulate(p, [start, start]);
  assert.equal(run.scheduled?.length, 3);
  const override = simulateManual(p, {target: light.id, action: 'Włącz'}, run);
  const end = advanceLights(override, 90);
  assert.equal(end.values[light.id], 'Włączone');
  assert.equal(end.values[second.id], 'Wyłączone');
});

test('light times are bounded and non-light outputs do not accept delays', () => {
  const {p, light, blind} = fixture();
  for (const delaySeconds of [-1, 0.5, 86401])
    assert.ok(actionProblem(p, {target: light.id, action: 'Włącz', delaySeconds}, false, true));
  assert.ok(actionProblem(p, {target: light.id, action: 'Wyłącz', offAfterSeconds: 3}, false, true));
  assert.ok(actionProblem(p, {target: blind.id, action: 'Zamknij', delaySeconds: 3}, false, true));
  const run = simulate(p, {target: light.id, action: 'Włącz', offAfterSeconds: 4});
  assert.equal(run.values[light.id], 'Włączone');
  assert.equal(advanceLights(run, 4).values[light.id], 'Wyłączone');
});

test('position is specific to the shade type and independent from light brightness', () => {
  const {p, blind, light} = fixture();
  assert.ok(actionOptions(p, blind.id, true).includes('Zamknij na 50%'));
  assert.ok(!actionOptions(p, blind.id).includes('Zamknij na 50%'));
  for (const action of ['Zamknij na -1%', 'Zamknij na 101%', '63%'])
    assert.ok(actionProblem(p, {target: blind.id, action}, false, true));
  for (const [percent, value] of [[0, 'Otwarte'], [1, 'Zamknięcie 1%'], [100, 'Zamknięte']] as const)
    assert.equal(simulate(p, {target: blind.id, action: `Zamknij na ${percent}%`}).values[blind.id], value);
  assert.ok(actionProblem(p, {target: light.id, action:'Zamknij na 30%'}, false, true));
  for (const control of ['Zasłony', 'Rolety']) {
    blind.control = control;
    assert.equal(actionProblem(p, {target: blind.id, action:'Zamknij na 30%'}, false, true), undefined);
    assert.ok(actionOptions(p, blind.id, true).includes('Zamknij na 50%'));
    assert.equal(simulate(p, {target:blind.id,action:'Zamknij na 37%'}).values[blind.id], 'Zamknięcie 37%');
    assert.ok(actionProblem(p, {target: blind.id, action:'Zamknij', slatAngle:0}, false, true));
  }
  blind.control = 'Markiza';
  assert.equal(simulate(p, {target:blind.id,action:'Wysuń na 75%'}).values[blind.id], 'Wysunięcie 75%');
  for (const control of ['Markiza', 'Siłownik okna dachowego']) {
    blind.control = control;
    assert.ok(actionProblem(p, {target: blind.id, action:'Zamknij na 30%'}, false, true));
    assert.ok(actionProblem(p, {target:blind.id,action:'Wysuń na 101%'}, false, true));
  }
});

test('blind slats work independently and in a single position command, including both angle limits', () => {
  const {p, blind, scene, start} = fixture();
  const cmd = scene.actions[1];
  for (const angle of [0, 35, 90]) {
    cmd.slatAngle = angle;
    assert.equal(simulate(p,start).values[blind.id], 'Zamknięcie 63% · Lamele ' + angle + '°');
  }
  for (const angle of [-1,91,1.5,NaN]) assert.ok(actionProblem(p,{...cmd,slatAngle:angle},false,true));
  for (const action of ['Otwórz','Zamknij na 0%','Stop']) assert.ok(actionProblem(p,{...cmd,action},false,true));
  assert.ok(actionOptions(p,blind.id,true).includes(tiltOnly));
  assert.ok(!actionOptions(p,blind.id).includes(tiltOnly));
  cmd.action = tiltOnly;
  const before = {[blind.id]:'Zamknięcie 43% · Lamele 15°'};
  assert.equal(simulate(p,start,before).values[blind.id], 'Zamknięcie 43% · Lamele 90°');
  assert.equal(simulate(p,start).values[blind.id], 'Wysokość bez zmian · Lamele 90°');
  const raised = simulate(p,start,{[blind.id]:'Otwarte'});
  assert.equal(raised.values[blind.id], 'Otwarte');
  assert.ok(raised.warnings.some(w=>w.includes('opuszczenia')));
  assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(p))).scenes, p.scenes);
});

test('changing the angle invalidates only the affected legacy record', () => {
  const {p, scene} = fixture();
  const second = {...newScene(), actions:[{...scene.actions[1],id:'second-blind'}]};
  p.scenes.push(second);
  for (const s of [scene,second]) s.trial = {testedAt:100, ok:true};
  const old = structuredClone(p);
  scene.actions[1].slatAngle=0;
  updateSceneTrials(old,p);
  assert.equal(scene.trial?.stale,true);
  assert.deepEqual(p.scenes[1].trial,old.scenes[1].trial);
});

test('changing or removing a blind detaches tilt without affecting other scene settings', () => {
  const {p, blind, scene, room} = fixture();
  scene.actions[1].slatAngle=35;
  const only = newScene();
  only.actions = [{id:'only', target:blind.id, action:tiltOnly,slatAngle:30}];
  p.scenes.push(only);
  const removed = removeTargets(p,[blind.id]);
  assert.equal(removed.scenes[1].actions[0].action,'Do ustalenia');
  assert.equal(removed.scenes[0].actions[1].slatAngle,undefined);
  changeCircuitControl(room,blind,'Rolety',p.scenes);
  assert.equal(scene.actions[1].slatAngle, undefined);
  assert.equal(scene.actions[1].action, 'Zamknij na 63%');
  assert.equal(only.actions[0].action,'Do ustalenia');
  assert.equal(scene.actions[0].delaySeconds,10);
});

test('detector scenes respect a contact lock on partial closure and still schedule lights', () => {
  const {p, room, start, blind, light, scene} = fixture();
  scene.actions[1].slatAngle = 30;
  const contact = addControlPoint(p, room.id, undefined, 'window');
  const rule = newDetectorRule('opened');
  rule.actions = [{id:'lock',target:blind.id,action:lockShades},{...start,id:'scene'}];
  contact.detector!.rules.push(rule);
  const result = simulateDetector(p, contact, 'opened', {period:'day',lux:100,manual:false,elapsedSeconds:0});
  assert.equal(result.values[blind.id], undefined);
  assert.ok(result.warnings.some(w => w.includes('pominięto zamykanie')));
  assert.equal(advanceLights(result, 10).values[light.id], '37%');
});

test('room selection keeps the original scene and unaffected settings after reload', () => {
  const {p, scene, room, other} = fixture();
  const before = structuredClone(scene);
  removeSceneRoom(p, scene, other.id);
  assert.deepEqual(sceneRoomIds(p, scene), [room.id]);
  assert.deepEqual(scene.actions, before.actions.slice(0, 2));
  addSceneRoom(p, scene, other.id);
  assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(p))).scenes, [scene]);
  assert.equal(before.id, scene.id);
});

test('diagram, agreements and Excel describe timed actions and exact blind positions', async () => {
  const {p, scene, start} = fixture();
  scene.actions[1].slatAngle = 35;
  const options = orbitOptions(p);
  const diagram = orbitModel(p, options, options[0]);
  const result = orbitModel(p, options, options[0], simulate(p, start));
  assert.match(JSON.stringify(result), /37% za 10 s/);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await (await buildXlsx(p)).arrayBuffer());
  const xlsx = JSON.stringify(workbook.worksheets.map(s => s.getSheetValues()));
  for (const cmd of scene.actions) {
    const text = actionDescription(cmd);
    for (const output of [JSON.stringify(diagram), JSON.stringify(projectAgreements(p)), xlsx])
      assert.ok(output.includes(text), text);
  }
});
