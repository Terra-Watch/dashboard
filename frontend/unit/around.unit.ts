import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bearingText, isInIt, lookItems, mostUrgent, nearestFirst, type AroundItem, type AroundKind } from '../src/features/field/around.ts';
import type { Area } from '../src/features/forecast/model.ts';

const at = (key: string, lat: number, lon: number, kind: AroundKind = 'fire'): AroundItem => ({ key, kind, title: key, lat, lon, to: '/x' });
const me = { lat: 20, lon: 85 };

test('nearest first once the position is known, in the given order before that', () => {
  const items = [at('far', 20.5, 85), at('near', 20.05, 85), at('mid', 20.2, 85)];
  assert.deepEqual(nearestFirst(items, me).map(i => i.key), ['near', 'mid', 'far']);
  assert.deepEqual(nearestFirst(items, null).map(i => i.key), ['far', 'near', 'mid']);
  assert.equal(nearestFirst(items, null)[0].km, null);
  assert.equal(nearestFirst(items, me, 2).length, 2);
});

test('bearing text says distance, compass point and degrees; empty without a position', () => {
  const [west] = nearestFirst([at('w', 20, 84.98)], me);
  assert.match(bearingText(west), /^2\.1 km W 270°$/);
  assert.equal(bearingText(nearestFirst([at('w', 20, 84.98)], null)[0]), '');
});

test('the first thing shown is a waiting task, else the nearest, else nothing', () => {
  const waiting = [at('task', 21, 85)], others = [at('fire', 20.01, 85)];
  assert.equal(mostUrgent(waiting, others, me)?.key, 'task');
  assert.equal(mostUrgent([], others, me)?.key, 'fire');
  assert.equal(mostUrgent([], [], me), null);
});

test('with no task waiting, the first is the nearest satellite heat, then a place to look, then a station, however near the others are', () => {
  const station = at('stn', 20.001, 85, 'station'), look = at('look', 20.002, 85, 'look'), heat = at('heat', 20.5, 85, 'fire');
  assert.equal(mostUrgent([], [station, look, heat], me)?.key, 'heat');
  assert.equal(mostUrgent([], [station, look], me)?.key, 'look');
  assert.equal(mostUrgent([], [station], me)?.key, 'stn');
  assert.equal(mostUrgent([], [at('far', 21, 85, 'fire'), at('near', 20.1, 85, 'fire')], me)?.key, 'near');
  assert.equal(mostUrgent([], [at('a', 21, 85, 'fire'), at('b', 20.1, 85, 'fire')], null)?.key, 'a');       // no position: the order given, nothing guessed
});

test('"You are in it" is only for a place to look, under 5.5 km from the middle of its 11 km square', () => {
  assert.equal(isInIt({ kind: 'look', km: 5.49 }), true);
  assert.equal(isInIt({ kind: 'look', km: 5.5 }), false);
  assert.equal(isInIt({ kind: 'fire', km: 0.2 }), false);
  assert.equal(isInIt({ kind: 'look', km: null }), false);
});

const area = (id: number, level: Area['level'], chance: number, looks: number): Area => ({
  id, name: `A${id}`, state: 'OD', lat: 20, lon: 85, bbox: [85, 20, 85.5, 20.5], cells: 20, chance, expected_fires: 1, usual_fires: null, usual_chance: null, level, reliable: true,
  look: Array.from({ length: looks }, (_, i) => ({ cell_id: id * 100 + i, lat: 20 + i / 10, lon: 85, chance, place: i === 0 ? { name: 'Chhuipani', kind: 'village', km: 1, from_place: null } : null, inside: i === 1 ? { name: 'Similipal', kind: 'Reserved Forest' } : null })),
});
test('places to look come from High and Extreme areas only, highest first, a few from each, never a spot inside the square', () => {
  const items = lookItems([area(1, 'moderate', 0.2, 2), area(2, 'high', 0.4, 4), area(3, 'extreme', 0.7, 1), area(4, 'none', 0.01, 3)]);
  assert.deepEqual(items.map(i => i.key), ['look-3-300', 'look-2-200', 'look-2-201', 'look-2-202']);   // extreme first, three squares at most from an area
  assert.ok(items.every(i => i.kind === 'look'));
  assert.equal(items[0].title, 'Square by Chhuipani'); assert.equal(items[0].short, 'Chhuipani');
  assert.equal(items[2].title, 'Forest square'); assert.equal(items[2].sub, 'Similipal, reserved forest');
  assert.equal(lookItems([area(5, 'high', 0.4, 5)], 6, 2).length, 2);
  assert.equal(lookItems([area(6, 'high', 0.4, 0)]).length, 0);
  assert.equal(lookItems([area(7, 'high', 0.4, 1), area(8, 'high', 0.5, 1), area(9, 'high', 0.6, 1)], 2).length, 2);
});
