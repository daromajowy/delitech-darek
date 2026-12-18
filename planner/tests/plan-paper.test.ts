import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasLightPaper, inspectPaper } from '../src/plan-paper';

const white = [255, 255, 255, 255], ink = [22, 32, 38, 255], red = [210, 16, 5, 255];
const sample = (...pixels: number[][]) => new Uint8ClampedArray(pixels.flat());

test('white drawings and warm scans allow dark ink and a few coloured marks', () => {
  const cream = [243, 235, 211, 255];
  assert.ok(hasLightPaper(sample(white, ink, white, ink, white)));
  assert.ok(hasLightPaper(sample(cream, cream, white, ink, cream, red)));
});

test('already dark sheets and large colour fills keep their colours', () => {
  assert.equal(hasLightPaper(sample(ink, ink, ink, white)), false);
  assert.equal(hasLightPaper(sample(white, white, white, white, red, red)), false);
  assert.equal(hasLightPaper(sample([255, 252, 208, 255])), false);
});

test('empty samples and unavailable or blocked pixel access fall back to original', () => {
  assert.equal(hasLightPaper(sample()), false);
  assert.equal(hasLightPaper(sample([255, 255, 255, 0])), false);
  assert.equal(inspectPaper({} as HTMLCanvasElement), false);
});
