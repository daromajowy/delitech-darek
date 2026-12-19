import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeRoomLabel, type LabelBox } from '../src/room-labels';
import { pointInPolygon } from '../src/room-geometry';

const box = (x: number, y: number, width = 60, height = 26) => ({ x, y, width, height });
const room = (x: number, y: number, w: number, h: number) => [
  { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
];
function clear(label: LabelBox, others: LabelBox[]) {
  for (const other of others) {
    const dx = Math.abs(label.x - other.x) - (label.width + other.width) / 2;
    const dy = Math.abs(label.y - other.y) - (label.height + other.height) / 2;
    assert.ok(Math.max(dx, dy) >= 6.99, 'reserve space around every pin and label');
  }
}

test('kitchen label clears O-04 across the full zoom range and returns to its anchor', () => {
  for (let percent = 50; percent <= 1000; percent++) {
    const width = 648 * percent / 100, height = 402 * percent / 100;
    const label = box(.7705 * width, .5135 * height, 62, 27);
    const pin = box(.817 * width, .527 * height, 58, 25);
    const before = { ...pin };
    const shape = room(.597 * width, .177 * height, .347 * width, .673 * height);
    const next = placeRoomLabel(label, shape, { width, height }, [pin]);
    assert.ok(!next.leader && pointInPolygon(next, shape));
    clear({ ...label, ...next }, [pin]);
    assert.deepEqual(pin, before);
    if (percent >= 230) assert.deepEqual(next, { x: label.x, y: label.y, leader: false });
  }
});

test('adjacent control points, circuits and multiline labels avoid one another', () => {
  const sheet = { width: 650, height: 420 };
  const shape = room(40, 35, 560, 350);
  const occupied = [box(300, 210, 46, 37), box(310, 170), box(270, 250), box(365, 215)];
  for (const label of [box(300, 210, 155, 44), box(303, 212, 68, 19), box(300, 206)]) {
    const next = placeRoomLabel(label, shape, sheet, occupied);
    assert.equal(next.leader, false);
    clear({ ...label, ...next }, occupied);
    occupied.push({ ...label, ...next });
  }
});

test('a label stays in an L-shaped room when a nearby position is available', () => {
  const shape = [{ x: 0, y: 0 }, { x: 300, y: 0 }, { x: 300, y: 60 },
    { x: 60, y: 60 }, { x: 60, y: 300 }, { x: 0, y: 300 }];
  const pin = box(150, 30), label = box(150, 30);
  const result = placeRoomLabel(label, shape, { width: 300, height: 300 }, [pin]);
  assert.ok(pointInPolygon(result, shape));
  assert.equal(result.leader, false);
  clear({ ...label, ...result }, [pin]);
});

test('a crowded tiny room keeps its name with a leader, even on the edge of a sheet', () => {
  const label = box(15, 15, 125, 40), shape = room(0, 0, 30, 30);
  const busy = [box(15, 15), box(25, 45), box(75, 35), box(135, 50)];
  const moved = placeRoomLabel(label, shape, { width: 350, height: 300 }, busy);
  assert.ok(moved.leader);
  clear({ ...label, ...moved }, busy);
  assert.ok(moved.x >= label.width / 2 && moved.y >= label.height / 2);
  assert.deepEqual(placeRoomLabel(label, shape, { width: 350, height: 300 }, []),
    { x: 15, y: 15, leader: false });
});
