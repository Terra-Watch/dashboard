import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { areaCentre, areaFeatures, cellBox, forestByArea, wordFeatures, type ForestCells, type GroundArea } from '../src/features/map/geojson.ts';

const forest = JSON.parse(readFileSync(new URL('../public/forecast/forest_cells.json', import.meta.url), 'utf8')) as ForestCells;
const day = JSON.parse(readFileSync(new URL('../../backend/app/area_forecast_data/2025-02-18.json', import.meta.url), 'utf8')) as { areas: GroundArea[] };

test('the cell box is the area bbox shifted half a cell south-west', () => {
  assert.deepEqual(cellBox([85.5, 20, 86, 20.5]), [85.45, 19.95, 85.95, 20.45]);
  assert.deepEqual(areaCentre({ bbox: [85.5, 20, 86, 20.5] }), [85.7, 20.2]);
});

test('every forest cell an area owns lies inside the area cell box (18 Feb 2025, all 652 areas)', () => {
  assert.equal(day.areas.length, 652);
  const owned = forestByArea(forest, day.areas).features.filter(f => f.properties.area !== -1);
  assert.ok(owned.length > 6000, String(owned.length));
  const byId = new Map(day.areas.map(a => [a.id, a]));
  for (const f of owned) {
    const [w, s, e, n] = cellBox(byId.get(f.properties.area as number)!.bbox), eps = 0.002;
    for (const poly of f.geometry.coordinates as number[][][][]) for (const [lon, lat] of poly[0]) assert.ok(lon >= w - eps && lon <= e + eps && lat >= s - eps && lat <= n + eps, `${f.properties.cell} ${lon},${lat}`);
  }
});

test('forest cells carry the level of their area; cells outside every area are unscored, never none', () => {
  const fc = forestByArea(forest, day.areas), level = new Map(day.areas.map(a => [a.id, a.level]));
  for (const f of fc.features) assert.equal(f.properties.level, f.properties.area === -1 ? 'unscored' : level.get(f.properties.area as number));
  assert.ok(fc.features.some(f => f.properties.area === -1), 'the known gap: a few forest cells have no area');
  assert.ok(forestByArea(forest, []).features.every(f => f.properties.level === 'none'), 'with nothing rated nothing is greyed');
});

test('area frames and level words: id on the feature and in the properties', () => {
  const a = areaFeatures(day.areas.slice(0, 3)), w = wordFeatures(day.areas.slice(0, 3), l => l.toUpperCase());
  for (const [i, f] of a.features.entries()) { assert.equal(f.id, day.areas[i].id); assert.equal(f.properties.area, day.areas[i].id); assert.ok(!/^near /.test(f.properties.name as string)); }
  assert.equal(w.features[0].properties.word, day.areas[0].level.toUpperCase());
});
