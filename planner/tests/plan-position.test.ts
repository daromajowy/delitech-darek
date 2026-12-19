import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizedDrop } from '../src/model';
import { clickPosition, closesOutline, dragPosition, nudgePlacement } from '../src/plan-position';

const origin = { pointerId: 7, timeStamp: 4, clientX: 44, clientY: 62, type: 'pointerdown' };
const last = { ...origin, timeStamp: 9, clientX: 152.625, clientY: 211.75, type: 'pointerup' };

test('release position wins over the grip offset and the scrolled sidebar delta', () => {
  const delta = { x: 101, y: 180 };
  assert.deepEqual(dragPosition(origin, delta, last), { x: 152.625, y: 211.75 });
  for (const other of [null, { ...last, pointerId: 8 }, { ...last, timeStamp: 1 }]) {
    assert.deepEqual(dragPosition(origin, delta, other), { x: 145, y: 242 });
  }
});

test('fractional release survives a rounded click without reusing unrelated releases', () => {
  const click = { ...last, clientX: 152, clientY: 211, type: 'click', detail: 1, timeStamp: 10 };
  assert.deepEqual(clickPosition(click, last), { x: last.clientX, y: last.clientY });
  for (const unrelated of [null, { ...last, pointerId: 99 }, { ...last, clientX: 13 }, { ...last, type: 'pointermove' }]) {
    assert.deepEqual(clickPosition(click, unrelated), { x: 152, y: 211 });
  }
});

test('transformed PDF retains exact positions, including edges, over 96 zoom levels', () => {
  for (let z = 50; z <= 1000; z += 10) {
    const rect = { left: 123.27 - 4.1 * z, top: 5.5 - 2.8 * z, width: 8.42 * z, height: 5.95 * z };
    const x = rect.left + rect.width * .56831, y = rect.top + rect.height * .343223;
    const pos = normalizedDrop(x, y, rect)!;
    assert.ok(Math.abs(pos.x * rect.width + rect.left - x) < 1e-8);
    assert.ok(Math.abs(pos.y * rect.height + rect.top - y) < 1e-8);
    assert.deepEqual(normalizedDrop(rect.left, rect.top, rect), { x: 0, y: 0 });
    assert.equal(normalizedDrop(rect.left - .001, y, rect), null);
  }
});

test('arrows move exactly one screen pixel, Shift moves ten, at every zoom', () => {
  const point = { documentId: 'plan', page: 2, x: .5, y: .5 };
  for (let z = 50; z <= 1000; z += 10) {
    const rect = { width: z * 8.42, height: z * 5.95 };
    for (const fast of [true, false]) {
      const px = fast ? 10 : 1;
      const left = nudgePlacement(point, rect, 'ArrowLeft', fast)!;
      const down = nudgePlacement(point, rect, 'ArrowDown', fast)!;
      assert.ok(Math.abs((point.x - left.x) * rect.width - px) < 1e-8);
      assert.ok(Math.abs((down.y - point.y) * rect.height - px) < 1e-8);
      assert.equal(left.y, point.y); assert.equal(down.x, point.x);
      assert.equal(left.page, 2); assert.equal(down.documentId, 'plan');
    }
    assert.equal(nudgePlacement({ ...point, x: 1 }, rect, 'ArrowRight', true)?.x, 1);
    assert.equal(nudgePlacement({ ...point, y: 0 }, rect, 'ArrowUp', true)?.y, 0);
    assert.equal(nudgePlacement(point, rect, 'Enter', false), null);
  }
});

test('a nearby new corner stays distinct from the polygon closing handle', () => {
  const points = [{ x: .1, y: .2 }, { x: .9, y: .2 }, { x: .9, y: .7 }];
  const size = { width: 1000, height: 500 };
  assert.equal(closesOutline(points.slice(0, 2), points[0], size, false), false);
  assert.equal(closesOutline(points, { x: .101, y: .202 }, size, false), true);
  assert.equal(closesOutline(points, { x: .1, y: .22 }, size, false), false);
  assert.equal(closesOutline(points, { x: .1, y: .22 }, size, true), true);
});
