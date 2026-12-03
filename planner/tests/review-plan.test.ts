import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../src/behavior';
import { simulateDetector } from '../src/detector-behavior';
import { lockShades, newDetectorRule } from '../src/detector-config';
import { addControlPoint, emptyRoom, newCircuit, newProject, newScene } from '../src/model';
import { reviewPlanTargets } from '../src/review-plan';

const command = (target: string, action: string) => ({ id: crypto.randomUUID(), target, action });
const plan = (page: number) => ({ documentId: 'drawing', page });
const area = (page: number) => ({ ...plan(page), x: .2, y: .2, width: .3, height: .3 });
function fixture() {
  const project = newProject();
  project.attachments.push({ id: 'drawing', name: 'Rzuty.pdf', mime: 'application/pdf', size: 1024 });
  project.floors = [{ id: 'ground', name: 'Parter', plan: plan(1) }, { id: 'upper', name: 'Piętro', plan: plan(2) }];
  const salon = emptyRoom('Salon'), kitchen = emptyRoom('Kuchnia'), study = emptyRoom('Gabinet', 'Piętro');
  project.rooms = [salon, kitchen, study];
  for (const room of project.rooms) {
    room.planArea = area(room === study ? 2 : 1);
    room.circuits.push({ ...newCircuit('Oświetlenie'), name: 'Lampa', control: 'Włącz / wyłącz' });
  }
  const key = addControlPoint(project, study.id);
  key.placement = { ...plan(2), x: .3, y: .3 };
  const otherKey = addControlPoint(project, salon.id);
  otherKey.placement = { ...plan(1), x: .3, y: .5 };
  return {project, salon, kitchen, study, key: project.points.find(p => p.id === key.id)!};
}

test('nested scene focuses only actual receiver rooms, groups their page and includes only the selected source pin', () => {
  const { project, salon, kitchen, study, key } = fixture();
  const scene = newScene(), nested = newScene();
  scene.roomIds = [study.id];
  scene.actions = [command(nested.id, 'Uruchom scenę')];
  nested.actions = [salon, kitchen].map(room => command(room.circuits[0].id, 'Włącz'));
  project.scenes.push(scene, nested);
  const result = simulate(project, command(scene.id, 'Uruchom scenę'), { [study.circuits[0].id]: 'Włączone' });
  const before = structuredClone(project);
  const selection = reviewPlanTargets(project, result, key.id);
  assert.deepEqual(selection.pages.map(p => [p.page, p.roomIds, p.pointIds]), [
    [1, [salon.id, kitchen.id], []], [2, [], [key.id]],
  ]);
  assert.deepEqual(selection.pages[0].roomEffects[salon.id], ['Lampa · Włączone']);
  assert.equal(selection.pages[1].floorId, 'upper');
  assert.deepEqual(reviewPlanTargets(project, result).pages.map(p => p.page), [1]);
  assert.deepEqual(reviewPlanTargets(project, undefined, key.id).pages, []);
  assert.deepEqual(project, before);
});

test('a skipped detector rule illuminates only its source; a shade interlock is a real effect without a new position', () => {
  const { project, kitchen, study } = fixture();
  const shade = { ...newCircuit('Osłony'), control: 'Roleta', name: 'Żaluzja' };
  kitchen.circuits.push(shade);
  const contact = addControlPoint(project, study.id, undefined, 'window');
  contact.placement = { ...plan(2), x: .6, y: .3 };
  const rule = newDetectorRule('opened');
  rule.condition = 'night';
  rule.actions = [command(shade.id, lockShades)];
  contact.detector!.rules = [rule];
  const context = { period: 'day' as const, lux: 900, elapsedSeconds: 100, manual: false };
  const skipped = simulateDetector(project, contact, 'opened', context);
  assert.deepEqual(reviewPlanTargets(project, skipped, contact.id).pages.map(p => [p.roomIds, p.pointIds]), [[[], [contact.id]]]);
  const triggered = simulateDetector(project, contact, 'opened', { ...context, period: 'night' });
  assert.deepEqual(triggered.changed, []);
  const affected = reviewPlanTargets(project, triggered, contact.id).pages[0];
  assert.deepEqual(affected.circuitIds, [shade.id]);
  assert.deepEqual(affected.roomEffects[kitchen.id], ['Żaluzja · Automatyczne zamykanie zablokowane']);
});

test('legacy placements choose their PDF pages, missing outlines and deleted documents stay explicit', () => {
  const { project, salon, kitchen, study, key } = fixture();
  delete salon.planArea;
  delete key.placement;
  kitchen.planArea = area(3);
  study.planArea = { ...area(1), documentId: 'deleted' };
  project.floors![1].plan = undefined;
  const result = { values: {}, changed: project.rooms.map(r => r.circuits[0].id), warnings: [] };
  const selection = reviewPlanTargets(project, result, key.id);
  assert.deepEqual(selection.pages.map(p => p.page), [3, 1]);
  assert.deepEqual(selection.pages[1].roomIds, [salon.id]);
  assert.deepEqual(selection.unplacedRoomIds, [salon.id, study.id]);
  assert.equal(selection.sourceUnplaced, true);
  assert.ok(selection.pages.every(p => !p.pointIds.length));
  project.attachments = [];
  assert.equal(reviewPlanTargets(project, result, key.id).pages.length, 0);
});
