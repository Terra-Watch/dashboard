import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bandAt, burnedAt, checkLine, destination, inGeom, type RunGeo } from '../src/features/firespread/model.ts';

// Kind: unit. The geometry and words the Spread outlook reading and ground section use.
const sq = (x: number, y: number, s: number) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
const bands: RunGeo = { type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { band: 1 }, geometry: { type: 'Polygon', coordinates: [sq(78, 17, 0.3), sq(78.1, 17.1, 0.05)] } },   // a hole in band 1
  { type: 'Feature', properties: { band: 3 }, geometry: { type: 'MultiPolygon', coordinates: [[sq(78.1, 17.1, 0.05)]] } },
] };
const t = (_k: string, d: string, o: Record<string, unknown> = {}) => d.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k]));

test('a point takes the highest band it lies in, and a hole does not count as the outer band', () => {
  assert.equal(bandAt(bands, 78.12, 17.12), 3);
  assert.equal(bandAt(bands, 78.2, 17.2), 1);
  assert.equal(bandAt(bands, 79, 17), 0);
  assert.equal(inGeom(78.12, 17.12, bands.features[0].geometry), false);
  assert.equal(burnedAt(bands, 78.12, 17.12), true);
});

test('destination goes the asked bearing and distance', () => {
  const [lon, lat] = destination([77, 14], 90, 111.19);
  assert.ok(Math.abs(lat - 14) < 0.02 && Math.abs(lon - 78.03) < 0.02);
  const [, north] = destination([77, 14], 0, 111.19);
  assert.ok(Math.abs(north - 15) < 0.01);
});

test('the check line is about the test fires when off and about this fire when on, and never says "far more" for a fire smaller than the band', () => {
  const overall = { fires: 244, top_band_capture_median: 0.75 } as never;
  assert.match(checkLine(false, undefined, overall, t), /On all 244 test fires of 2025 the top band held 75 % of what burned \(median\)/);
  const small = { burned_km2: 6.2, top_band_km2: 6.7, top_band_capture: 0.79, top_band_precision: 0.74 } as never;
  assert.doesNotMatch(checkLine(true, small, overall, t), /far more/);
  assert.match(checkLine(true, small, overall, t), /held 79 %/);
  const big = { burned_km2: 40, top_band_km2: 6.7, top_band_capture: 0.2, top_band_precision: 0.9 } as never;
  assert.match(checkLine(true, big, overall, t), /far more than the top band holds \(6.7 km²\)/);
});
