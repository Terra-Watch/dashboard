import assert from 'node:assert/strict';
import { test } from 'node:test';
import { actionsFor, actionLines, areaTitle, byLevel, dayChoices, defaultDay, exampleItems, expectedTotals, gridRefFor, istDay, shortDate, levelCounts, levelName, levelRank, outcomeWords, fireSeenWords, fireMarks, recordWords, shareText, vsUsual, inWords, type Action, type Area } from '../src/features/forecast/model.ts';

const t = (_k: string, fallback: string, o: Record<string, unknown> = {}) => fallback.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o[k] ?? ''));
const area = (o: Partial<Area> = {}): Area => ({ id: 1, name: 'near Kendu', state: 'OD', lat: 20.2, lon: 85.2, bbox: [85, 20, 85.5, 20.5], cells: 10, chance: 0.62, expected_fires: 3.1, usual_fires: 1.2, usual_chance: 0.4, level: 'extreme', reliable: true, ...o });
const actions: Action[] = [{ id: 'warn', min_chance: 0.1, text: 'Warn villages.' }, { id: 'patrol', min_chance: 0.3, text: 'Add a patrol.' }, { id: 'crew', min_chance: 0.6, text: 'Keep a crew ready.' }];

test('levels sort from extreme down to no rating', () => {
  assert.ok(levelRank('extreme') > levelRank('high') && levelRank('high') > levelRank('moderate') && levelRank('moderate') > levelRank('none'));
  assert.equal(levelName('none', t), 'None');
});

test('expected fires are put against the usual for the week, and missing usual says nothing', () => {
  assert.equal(vsUsual(2, null), null); assert.equal(vsUsual(3.1, 1.2), 'about 3 times the usual for this week');
});

test('inWords: concept A boundaries at 0.1, 0.85 and 0.95, never a number alone', () => {
  assert.equal(inWords(0), 'under 1 in 10'); assert.equal(inWords(0.0999), 'under 1 in 10'); assert.equal(inWords(0.1), 'about 1 in 10');
  assert.equal(inWords(0.5), 'about 5 in 10'); assert.equal(inWords(0.62), 'about 6 in 10');
  assert.equal(inWords(0.849), 'about 8 in 10'); assert.equal(inWords(0.85), 'about 9 in 10'); assert.equal(inWords(0.949), 'about 9 in 10');
  assert.equal(inWords(0.95), 'almost certain'); assert.equal(inWords(1), 'almost certain');
});

test('vsUsual in words: ratio boundaries 0.8, 1.2 and 1.8, and the quiet weeks under 0.3', () => {
  assert.equal(vsUsual(0.8, 1), 'less than usual for this week'); assert.equal(vsUsual(0.81, 1), 'about usual for this week');
  assert.equal(vsUsual(1.19, 1), 'about usual for this week'); assert.equal(vsUsual(1.2, 1), 'more than usual for this week');
  assert.equal(vsUsual(1.79, 1), 'more than usual for this week'); assert.equal(vsUsual(1.8, 1), 'about 2 times the usual for this week');
  assert.equal(vsUsual(3.1, 1.2), 'about 3 times the usual for this week');
  assert.equal(vsUsual(0.29, 0.2), 'quiet, as usual for this week'); assert.equal(vsUsual(0.3, 0.2), 'more than usual for this week');
  assert.equal(vsUsual(5, undefined), null);
});

test('each action is triggered by its own chance', () => {
  assert.deepEqual(actionsFor(area({ chance: 0.35 }), actions).map(a => a.on), [true, true, false]);
  assert.deepEqual(actionsFor(area({ chance: 0.05 }), actions).map(a => a.on), [false, false, false]);
});

test('the share text carries the date, level, places and the actions that are on', () => {
  const a = area({ look: [{ cell_id: 1, lat: 1, lon: 1, chance: 0.5, place: { name: 'Kendumundi', kind: 'village', km: 2, from_place: 'N' } }, { cell_id: 2, lat: 1, lon: 1, chance: 0.4, place: null }] });
  const s = shareText(a, '2025-03-15', 'Today', t, actions);
  assert.match(s, /Today, 2025-03-15 · near Kendu, OD: fire danger is Extreme \(about 6 in 10 chance/); assert.match(s, /Places to check: Kendumundi\./); assert.match(s, /Warn villages\. Add a patrol\. Keep a crew ready\./);
});

test('yesterday record says how many High or Extreme areas had a fire, and is silent without data', () => {
  assert.equal(recordWords(undefined, t), null);
  assert.match(recordWords({ date: '2025-03-14', areas_with_fire: 295, in_high_or_extreme: 282, areas_rated_high_or_extreme: 367, of_those_with_fire: 282 }, t) as string, /282 of the 367 areas rated High or Extreme, and 282 of the 295/);
});

test('today and tomorrow are India calendar days, and a missing day is never replaced by another', () => {
  const night = new Date('2026-12-15T20:00:00Z');       // 01:30 on the 16th in India
  assert.equal(istDay(night), '2026-12-16'); assert.equal(istDay(night, 1), '2026-12-17');
  const c = dayChoices(['2025-03-15', '2026-12-16'], night);
  assert.deepEqual(c.map(x => [x.date, x.issued]), [['2026-12-16', true], ['2026-12-17', false]]);
  assert.equal(defaultDay(c), 'today'); assert.equal(defaultDay(dayChoices(['2026-12-17'], night)), 'tomorrow'); assert.equal(defaultDay(dayChoices([], night)), 'today');
  assert.match(shortDate('2026-12-16'), /16 Dec/);
});

test('burning now words put likely detections first and stay silent without any', async () => {
  const { burningWords } = await import('../src/features/forecast/model.ts');
  const t = (_k: string, d: string, o?: Record<string, unknown>) => d.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(o?.[k] ?? ''));
  const a = (b?: object) => ({ burning_now: b }) as never;
  assert.equal(burningWords(a(), t), null); assert.match(burningWords(a({ likely: 3, unconfirmed: 2 }), t)!, /3 likely.*2 more/); assert.match(burningWords(a({ unconfirmed: 4 }), t)!, /none likely/);
});

test('an archived day says what was actually detected, and a live forecast says nothing', () => {
  assert.equal(outcomeWords(undefined, '2025-03-15', t), null);
  assert.match(outcomeWords({ areas_with_fire: 288, in_high_or_extreme: 267, areas_rated_high_or_extreme: 349, of_those_with_fire: 267 }, '2025-03-15', t) as string, /in 288 areas\. Of the 349 areas rated High or Extreme, 267 had a fire \(about 8 in 10\); 21 areas with a fire were rated lower\./);
  assert.match(outcomeWords({ areas_with_fire: 3, in_high_or_extreme: 0, areas_rated_high_or_extreme: 0, of_those_with_fire: 0 }, '2025-03-15', t) as string, /0 had a fire; 3 areas/);
  assert.equal(fireSeenWords(area(), t), null); assert.match(fireSeenWords(area({ fire_detected: true }), t) as string, /A fire was detected/); assert.match(fireSeenWords(area({ fire_detected: false }), t) as string, /No fire was detected/);
});

test('fire squares can be limited to the more forested ones', () => {
  const a1 = area({ id: 40171 }); const f = { areas: [a1], fire_cells: [[20.25, 85.75, 1.0], [20.35, 85.75, 0.55], [20.3, 85.8, 0.25], [20.4, 85.9]] as Array<[number, number, number?]> };
  assert.equal(fireMarks(f, f.areas, 0).length, 4); assert.equal(fireMarks(f, f.areas, 0.5).length, 3);   // a square without a share counts as forest
  assert.equal(fireMarks(f, f.areas, 0.8).length, 2);
});

test('the area list: titles without "near", highest level first, counts, totals, and the actions an area reaches', () => {
  assert.equal(areaTitle(area()), 'Kendu'); assert.equal(areaTitle(area({ name: 'Kendu' })), 'Kendu');
  const sorted = [area({ id: 1, level: 'none', chance: 0.9 }), area({ id: 2, level: 'high', chance: 0.4 }), area({ id: 3, level: 'high', chance: 0.5 }), area({ id: 4, level: 'extreme', chance: 0.7 })].sort(byLevel);
  assert.deepEqual(sorted.map(a => a.id), [4, 3, 2, 1]);
  assert.deepEqual(levelCounts(sorted), { none: 1, moderate: 0, high: 2, extreme: 1 });
  assert.deepEqual(expectedTotals([area({ expected_fires: 1, usual_fires: 2 }), area({ expected_fires: 2, usual_fires: null })]), { expected: 3, usual: 2 });
  assert.equal(expectedTotals([area({ usual_fires: null })]).usual, null);
  assert.deepEqual(actionLines(area({ chance: 0.35 }), actions), ['Add a patrol.', 'Warn villages.']);   // highest first
  assert.deepEqual(actionLines(area({ chance: 0.05 }), actions), []);
});

test('the Past examples menu lists scenes first, then each other archived day as all covered states', () => {
  const scene = { id: '2025-03-10-OD', date: '2025-03-10', state: 'OD', label: 'Odisha · 10 Mar 2025', rated: 1, fire: 1, hit: 1, missed: 0, false_alarms: 0 };
  assert.deepEqual(exampleItems(['2025-02-18', '2025-03-10'], [scene]), [{ key: '2025-03-10-OD', date: '2025-03-10', state: 'OD', sub: 'Odisha · 10 Mar 2025' }, { key: '2025-02-18', date: '2025-02-18', state: '', sub: 'All covered states' }]);
  assert.deepEqual(exampleItems([], []), []);
});

test('grid references: A to E from the west, 1 to 5 from the north, and a square on the edge stays on the grid', () => {
  const a = { bbox: [85.5, 20, 86, 20.5] as [number, number, number, number] };   // cell box 85.45-85.95 E, 19.95-20.45 N
  assert.equal(gridRefFor(a, { lat: 20.4, lon: 85.5 }), 'A1'); assert.equal(gridRefFor(a, { lat: 20.0, lon: 85.9 }), 'E5');
  assert.equal(gridRefFor(a, { lat: 20.2, lon: 85.7 }), 'C3');
  assert.equal(gridRefFor(a, { lat: 21, lon: 90 }), 'E1'); assert.equal(gridRefFor(a, { lat: 19, lon: 80 }), 'A5');   // outside: clamped
});
