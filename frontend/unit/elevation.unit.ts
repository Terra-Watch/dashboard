import assert from 'node:assert/strict';
import test from 'node:test';
import { bilinear, decodeTerrarium, tileXY } from '../src/features/map/elevation.ts';

const N = 4;
const ramp = Float32Array.from({ length: N * N }, (_, i) => (i % N) * 100 + Math.floor(i / N) * 10);   // 0..300 across, +10 per row

test('Terrarium decoding: R*256 + G + B/256 - 32768', () => {
  assert.deepEqual([...decodeTerrarium([128, 100, 0, 255], 1)], [100]);
  const px = decodeTerrarium([128, 100, 0, 255, 128, 100, 128, 255, 0, 0, 0, 255, 127, 255, 255, 255], 2);
  assert.deepEqual([...px], [100, 100.5, -32768, 127 * 256 + 255 + 255 / 256 - 32768]);
});

test('bilinear reads a pixel centre exactly and blends between centres', () => {
  assert.equal(bilinear(ramp, 0.5 / N, 0.5 / N, N), 0);                 // centre of the first pixel
  assert.equal(bilinear(ramp, 1.5 / N, 0.5 / N, N), 100);               // centre of the second
  assert.equal(bilinear(ramp, 1 / N, 0.5 / N, N), 50);                  // halfway between two centres
  assert.equal(bilinear(ramp, 1 / N, 1 / N, N), 55);                    // halfway in both directions
});

test('bilinear clamps at the tile edge: no value outside the first and last centre', () => {
  assert.equal(bilinear(ramp, 0, 0, N), 0);
  assert.equal(bilinear(ramp, -0.3, 0.5, N), bilinear(ramp, 0, 0.5, N));
  const far = bilinear(ramp, 1, 1, N);
  assert.ok(far > 320 && far <= 330, String(far));                      // the last centre (330) less a sliver, never beyond it
  assert.equal(bilinear(ramp, 1.5, 1.5, N), far);
});

test('tile position of a point: Greenwich equator is the corner of the world, and zoom doubles it', () => {
  const a = tileXY(0, 0, 1); assert.deepEqual([a.fx, a.fy], [1, 1]);
  const b = tileXY(-180, 0, 3); assert.equal(b.fx, 0);
  const c = tileXY(82.7, 20.1, 10); assert.ok(Math.floor(c.fx) === 747 && Math.floor(c.fy) === 453, `${c.fx} ${c.fy}`);
});
