import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markerLayout, markerSize } from '../src/plan-markers';

const pin = (x: number, y = 100) => ({ x, y, width: 58, height: 28, symbolWidth: 26, symbolHeight: 26 });

test('zoom out caps plan-relative growth and zoom in restores the original size', () => {
  assert.equal(markerSize(.5), .6);
  assert.equal(markerSize(1), .8);
  assert.equal(markerSize(2), 1);
  for (let i = 50; i <= 1000; i++) {
    const zoom = i / 100;
    assert.ok(markerSize(zoom) <= 1.2 * zoom && markerSize(zoom) <= 1);
    assert.ok(markerSize(zoom) >= markerSize(zoom - .01));
  }
});

test('only neighbours lose their captions and roomier views get them back', () => {
  const pins = [pin(145), pin(400), pin(100), pin(100, 180)];
  assert.deepEqual(markerLayout(pins, 1).map(p => p.compact), [true, false, true, false]);
  assert.ok(markerLayout(pins, .5).every(p => p.compact));
  assert.ok(markerLayout(pins.map(p => ({ ...p, x: p.x * 2 })), 2).every(p => !p.compact));
});

test('packed pins account for frame height, socket width and coincident anchors', () => {
  const wide = { ...pin(100), width: 96, symbolWidth: 70 };
  const tall = { ...pin(350), height: 84, symbolHeight: 84 };
  const [a, b, c, d, e, f] = markerLayout([wide, pin(134), tall, pin(350, 139), pin(500), pin(500)], 1);
  assert.ok(a.size * 35 + b.size * 13 + 4 <= 34);
  assert.ok(c.size * 42 + d.size * 13 + 4 <= 39);
  assert.ok(e.size > 0 && e.size <= .5);
  assert.deepEqual(e, f);
});

test('a dense group on a narrow phone stays separated even at minimum zoom', () => {
  const pins = [pin(60), pin(67), pin(60, 106.8), pin(67, 106.8)];
  const layout = markerLayout(pins, .5);
  assert.ok(layout.every(p => p.compact && p.size * 26 < 6.8 && p.size * 26 >= 5));
});
