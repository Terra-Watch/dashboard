import assert from 'node:assert/strict';
import test from 'node:test';
import { exaggeration, layoutSection, legKm, makeLatest, pointsAlong, runsOf, sampleSection, type LonLat, type Section, type SectionPoint, type Skin } from '../src/features/map/section.ts';

const pt = (km: number, e: number | null): SectionPoint => ({ lon: 0, lat: 0, km, e });

test('pointsAlong: n + 1 points, from the start to the end, spaced evenly along a bent line', () => {
  const path: LonLat[] = [[82, 20], [83, 20], [83, 21]];
  const pts = pointsAlong(path, 10), total = legKm(path[0], path[1]) + legKm(path[1], path[2]);
  assert.equal(pts.length, 11); assert.deepEqual([pts[0].lon, pts[0].lat], [82, 20]);
  assert.ok(Math.abs(pts[10].lon - 83) < 1e-9 && Math.abs(pts[10].lat - 21) < 1e-9);
  assert.ok(Math.abs(pts[10].km - total) < 1e-9 && Math.abs(pts[5].km - total / 2) < 1e-9);
  assert.deepEqual(pointsAlong([[82, 20]], 10), []);
});

test('runsOf: a run changes where the skin changes, and a gap without a skin is its own run', () => {
  const forest: Skin = { fill: 'sp-none', h: 6 }, high: Skin = { fill: 'sp-high', h: 7 };
  const pts = [0, 1, 2, 3, 4, 5].map(i => pt(i, 100));
  const kinds = [forest, forest, null, null, high, high];
  const runs = runsOf(pts, p => kinds[p.km]);
  assert.deepEqual(runs.map(r => [r.key, r.from, r.to]), [['sp-none', 0, 1], [null, 2, 3], ['sp-high', 4, 5]]);
  assert.deepEqual(runsOf([], () => forest), []);
  assert.equal(runsOf(pts, () => forest).length, 1);
});

test('exaggeration: how much taller than the land, rounded, never under 1', () => {
  // 257 km over 600 px is 428 m a pixel across; 600 m over 100 px is 6 m a pixel up: x71
  assert.equal(exaggeration(257, 600, 600, 100), 71);
  assert.equal(exaggeration(257, 600, 60, 100), 714);          // a flat line (60 m minimum span) is stretched more
  assert.equal(exaggeration(0.01, 600, 600, 100), 1);          // a short line is never "x0"
  assert.equal(exaggeration(1, 1000, 1000, 1), 1);
});

test('layoutSection: the ground line, the skin, the height label and the x factor follow the width', () => {
  const sec: Section = { pts: [pt(0, 100), pt(5, 400), pt(10, 160)], tot: 10 };
  const wide = layoutSection(sec, 600, 128, () => ({ fill: 'sp-high', h: 8 }), [{ type: 'end', km: 0, label: 'X' }, { type: 'flag', km: 5, lift: 3 }]);
  const narrow = layoutSection(sec, 300, 128, () => null);
  assert.equal(wide.hi, 400); assert.equal(wide.lo, 100); assert.equal(wide.total, '10 km');
  assert.equal(wide.skins.length, 1); assert.equal(narrow.skins.length, 0);
  assert.equal(wide.marks[0].x, 18); assert.ok(wide.marks[1].x > 18 && wide.marks[1].x < 600 - 18);
  assert.ok(narrow.ex > wide.ex, `${narrow.ex} vs ${wide.ex}`);       // the same land squeezed into a narrower drawing needs a larger factor
  assert.match(layoutSection({ pts: [pt(0, null), pt(3, null)], tot: 3 }, 400, 100, () => null).total, /^3\.0 km$/);
});

test('the newest request wins: an older sampling run returns null and never draws', async () => {
  const latest = makeLatest();
  const path: LonLat[] = [[82, 20], [83, 20]];
  let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  const first = latest.next();
  const slow = sampleSection(path, 4, async () => { await gate; return 100; }, () => latest.isCurrent(first));
  const second = latest.next();
  const fast = sampleSection(path, 4, async () => 200, () => latest.isCurrent(second));
  release();
  assert.equal(await slow, null);
  const done = await fast;
  assert.equal(done?.pts.length, 5); assert.ok(done!.pts.every(p => p.e === 200));
  assert.ok(done!.tot > 100 && done!.tot < 110);
});

test('a section with no heights still samples (flat line), and a single point has no section', async () => {
  const sec = await sampleSection([[82, 20], [82, 21]], 3, async () => null, () => true);
  assert.deepEqual(sec?.pts.map(p => p.e), [null, null, null, null]);
  assert.deepEqual((await sampleSection([[82, 20]], 3, async () => 1, () => true))?.pts, []);
});
