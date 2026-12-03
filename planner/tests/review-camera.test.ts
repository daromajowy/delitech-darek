import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewCamera } from '../src/review-camera';
import { polygonRoomArea } from '../src/room-geometry';

const viewport = { width: 640, height: 360 };
const width = 900, height = 600;
const fit = Math.min((viewport.width - 32) / width, (viewport.height - 32) / height);

test('review framing follows all marked rooms and the real control point on the sheet', () => {
  const first = polygonRoomArea('ground', 1, [{ x: .1, y: .2 }, { x: .3, y: .2 }, { x: .2, y: .35 }]);
  const second = { documentId: 'ground', page: 1, x: .65, y: .5, width: .15, height: .2 };
  const marker = { x: .9, y: .4 };
  const camera = reviewCamera([first, second], [marker], viewport, width, height, fit)!;
  assert.equal(camera.centerX, .5);
  assert.ok(Math.abs(camera.centerY - .45) < 1e-10);
  assert.ok(.8 * width * fit * camera.zoom <= viewport.width - 80 + 1e-10);
  assert.ok(.5 * height * fit * camera.zoom <= viewport.height - 100 + 1e-10);
});

test('source-only camera stays finite and an unmapped action has no focus', () => {
  assert.deepEqual(reviewCamera([], [{ x: .75, y: .2 }], viewport, width, height, fit), { zoom: 3.2, centerX: .75, centerY: .2 });
  assert.equal(reviewCamera([], [], viewport, width, height, fit), undefined);
});
