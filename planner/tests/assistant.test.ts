import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestion, helpTopics, steps } from '../src/assistant';
import { emptyRoom, exampleProject, newProject } from '../src/model';
import { reviewItems } from '../src/behavior';

test('assistant allows starting without a plan and guides the active room through its first circuit', () => {
  const p = newProject();
  assert.equal(suggestion(null, 0, '', '').to, undefined);
  assert.equal(suggestion(p, 0, '', '').to, 'rooms');
  const r = emptyRoom('Pracownia', 'Parter');
  p.rooms.push(r);
  assert.equal(suggestion(p, 0, r.id, '').to, 'circuits');
  assert.match(suggestion(p, 1, r.id, '').title, /Pracownia/);
  assert.equal(suggestion(p, 2, r.id, '').to, 'circuits');
  assert.equal(suggestion(p, 1, '', '').to, 'rooms');
  r.floorId = 'floor';
  p.floors = [{ id: 'floor', name: 'Parter', plan: { documentId: 'pdf', page: 1 } }];
  assert.equal(suggestion(p, 0, r.id, '').short, 'Oznacz pokój');
  assert.match(suggestion(p, 1, r.id, '').text, /Przeciągnij/);
});

test('assistant suggests simulation, then an open issue from the summary without changing the project', () => {
  const p = exampleProject();
  const original = structuredClone(p);
  const at = (step: number) => suggestion(p, step, p.rooms[0].id, p.points[0]?.id ?? '');
  assert.equal(at(1).to, 'simulation');
  assert.equal(at(2).to, 'simulation');
  assert.equal(at(3).to, 'summary');
  assert.deepEqual(at(4).to, reviewItems(p)[0] ?? 'documents');
  assert.deepEqual(p, original);
  p.scenes = [];
  assert.equal(at(1).to, 'scenes');
  p.points = [];
  assert.equal(at(2).to, 'controls');
});

test('assistant offers relevant questions at every stage and searches across stages without Polish accents', () => {
  steps.forEach((_, step) => {
    const topics = helpTopics(step, '');
    assert.ok(topics.length >= 2 && topics.every(t => t.step === step));
  });
  assert.equal(helpTopics(0, '  WILGOTNOSC  czujnik ')[0].to, 'circuits');
  assert.equal(helpTopics(3, 'kilka obwodow')[0].to, 'controls');
  assert.equal(helpTopics(1, 'excel')[0].to, 'documents');
  assert.equal(helpTopics(4, 'nieistniejącapozycja').length, 0);
});
