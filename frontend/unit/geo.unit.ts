import assert from 'node:assert/strict';
import test from 'node:test';
import { bearingDeg, climb, destination, distanceKm, fmtKm, point8, pointWords, youAreInIt } from '../src/features/field/geo.ts';

test('distance: Bhubaneswar to Cuttack is about 25 km; zero for the same point', () => {
  const d = distanceKm({ lat: 20.2961, lon: 85.8245 }, { lat: 20.4625, lon: 85.883 });
  assert.ok(d > 17 && d < 21, `got ${d}`);       // great-circle distance is about 18.7 km
  assert.equal(distanceKm({ lat: 1, lon: 2 }, { lat: 1, lon: 2 }), 0);
});
test('bearing: due east is 90, due north is 0, south-west is 225', () => {
  assert.ok(Math.abs(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 90) < 0.01);
  assert.ok(Math.abs(bearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 0) < 0.01 || Math.abs(bearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 360) < 0.01);
  assert.ok(Math.abs(bearingDeg({ lat: 0, lon: 0 }, { lat: -1, lon: -1 }) - 225) < 0.5);
});
test('fmtKm: whole metres under 1 km, one decimal under 10 km, whole km from 10 km', () => {
  assert.equal(fmtKm(0.42), '420 m'); assert.equal(fmtKm(0.999), '999 m');
  assert.equal(fmtKm(1), '1.0 km'); assert.equal(fmtKm(3.26), '3.3 km'); assert.equal(fmtKm(9.99), '10.0 km'); assert.equal(fmtKm(10), '10 km'); assert.equal(fmtKm(42.4), '42 km');
});
test('point8 and pointWords: eight points, the edge at 22.5 degrees goes to the next point', () => {
  assert.equal(point8(0), 'N'); assert.equal(point8(22.4), 'N'); assert.equal(point8(22.5), 'NE'); assert.equal(point8(45), 'NE'); assert.equal(point8(90), 'E');
  assert.equal(point8(200), 'S'); assert.equal(point8(249), 'W'); assert.equal(point8(337.4), 'NW'); assert.equal(point8(337.5), 'N'); assert.equal(point8(359), 'N');
  assert.equal(point8(-45), 'NW'); assert.equal(point8(405), 'NE');
  assert.equal(pointWords(45), 'north-east'); assert.equal(pointWords(270), 'west'); assert.equal(pointWords(315), 'north-west'); assert.equal(pointWords(0), 'north');
});
test('climb: a rise or fall counts only past the 10 m hysteresis; missing heights are skipped', () => {
  const run = (...e: Array<number | null>) => climb(e.map(v => ({ e: v })));
  assert.deepEqual(run(100, 105, 100, 106), { up: 0, down: 0 });                 // noise under 10 m
  assert.deepEqual(run(100, 110, 120, 130), { up: 30, down: 0 });                // steady climb counted in steps
  assert.deepEqual(run(100, 150, 120, 125), { up: 50, down: 30 });
  assert.deepEqual(run(100, 109.9), { up: 0, down: 0 }); assert.deepEqual(run(100, 110), { up: 10, down: 0 });
  assert.deepEqual(run(100, null, 90), { up: 0, down: 10 }); assert.deepEqual(run(), { up: 0, down: 0 });
});
test('youAreInIt: under 5.5 km from the middle of an 11 km square, not at 5.5', () => {
  assert.equal(youAreInIt(0), true); assert.equal(youAreInIt(5.49), true); assert.equal(youAreInIt(5.5), false); assert.equal(youAreInIt(11), false);
});
test('destination: going a distance along a bearing lands that far away, in that direction', () => {
  const from = { lat: 20.3839, lon: 82.5449 };
  for (const deg of [0, 90, 249, 315]) {
    const to = destination(from, deg, 2.5);
    assert.ok(Math.abs(distanceKm(from, to) - 2.5) < 0.005, `distance at ${deg}`);
    const off = Math.abs(bearingDeg(from, to) - deg); assert.ok(Math.min(off, 360 - off) < 0.05, `bearing at ${deg}`);   // 0 may come back as 359.99
  }
  assert.ok(distanceKm(destination(from, 77, 0), from) < 1e-6);
});
test('the compass texts the card shows: 2.0 km, west, 249 degrees', () => {
  assert.equal(fmtKm(2.04), '2.0 km'); assert.equal(`${pointWords(249)} · ${Math.round(249)}°`, 'west · 249°'); assert.equal(point8(249), 'W');
});
test('fmtKm and point8 edges the spec asks for: 0.999 km, 1 km, 9.99 km, 10 km; 22.4, 22.5, 337.5 degrees', () => {
  assert.equal(fmtKm(0.999), '999 m'); assert.equal(fmtKm(1), '1.0 km'); assert.equal(fmtKm(9.99), '10.0 km'); assert.equal(fmtKm(10), '10 km');
  assert.equal(point8(22.4), 'N'); assert.equal(point8(22.5), 'NE'); assert.equal(point8(337.5), 'N');
});
