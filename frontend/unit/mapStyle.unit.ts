import assert from 'node:assert/strict';
import test from 'node:test';
import { mapTokens, type MapMode } from '../src/features/map/mapTokens.ts';
import { BASE_LAYERS, DIM, buildStyle, defaultState, focus, styleProps, visibility, type StyleState } from '../src/features/map/style.ts';

const ORIGIN = 'https://terra-watch.example';
const MODES: MapMode[] = ['day', 'night', 'sun'];
// docs/redesign/v2/concept-a.html L536-595, in drawing order
const CONCEPT_IDS = ['bg', 'cr', 'lc-farm', 'lu-farm', 'lc-grass', 'lu-scrub', 'lc-wood', 'lu-wood', 'lu-urban', 'lc-urban', 'hs', 'lake', 'river', 'forest-tint', 'forest-pat', 'contour', 'forest-edge', 'roads-case', 'roads', 'track',
  't-forest', 't-forest-edge', 't-ctr-r', 't-ctr-f', 't-tint', 't-over', 'forest-unscored', 't-b-fill', 't-b-tint', 't-b-edge', 't-burn', 't-burn-edge', 't-start', 't-look-fill', 't-look',
  'area-hit', 'area-lv-case', 'area-lv', 'area-edge', 'look', 'band-fill', 'band-pat', 'band-edge', 'burned-pat', 'burned-edge', 'start', 'start-edge', 'rtt-poke', 'look-fill', 'cut', 'cut-hi',
  't-ctr-lab', 't-ctr-lab-f', 't-vil', 't-town', 't-word', 'vil', 'town', 'word'];
const paintOf = (mode: MapMode, id: string, name: string, st: StyleState = defaultState('3d')) => { const hit = styleProps(mode, st).find(p => p[0] === id && p[2] === name); assert.ok(hit, `${id} ${name}`); return hit[3]; };

test('the style has the concept A layer ids in order', () => {
  assert.deepEqual(buildStyle('day', defaultState('3d'), ORIGIN).layers.map(l => l.id), CONCEPT_IDS);
  assert.deepEqual(BASE_LAYERS.map(l => l.id), CONCEPT_IDS);
});

test('no source or file URL leaves the page origin', () => {
  for (const view of ['3d', '2d'] as const) {
    const style = buildStyle('day', defaultState(view), ORIGIN) as unknown as { glyphs: string; sprite?: string; sources: Record<string, { url?: string; tiles?: string[]; data?: unknown }> };
    const urls = [style.glyphs, style.sprite, ...Object.values(style.sources).flatMap(s => [s.url, ...(s.tiles ?? [])])].filter((u): u is string => typeof u === 'string');
    assert.ok(urls.length > 5);
    for (const url of urls) assert.ok(!/^(pmtiles:\/\/)?https?:\/\//.test(url) || url.replace(/^pmtiles:\/\//, '').startsWith(ORIGIN), url);
  }
});

test('paints per mode equal the token tables (BUILD_SPEC 1.4, 1.5)', () => {
  for (const mode of MODES) {
    const t = mapTokens(mode);
    assert.equal(paintOf(mode, 'bg', 'background-color'), t.bg);
    assert.equal(paintOf(mode, 'lake', 'fill-color'), t.water);
    assert.equal(paintOf(mode, 'river', 'line-color'), t.waterLine);
    assert.equal(paintOf(mode, 'roads', 'line-color'), t.road);
    assert.equal(paintOf(mode, 'roads-case', 'line-color'), t.roadCasing);
    assert.deepEqual([paintOf(mode, 'lc-wood', 'fill-color'), paintOf(mode, 'lc-wood', 'fill-opacity')], t.wood);
    assert.equal(paintOf(mode, 'cr', 'color-relief-opacity'), t.reliefOpacity);
    assert.deepEqual(paintOf(mode, 'cr', 'color-relief-color'), ['interpolate', ['linear'], ['elevation'], ...t.relief.flat()]);
    assert.equal(paintOf(mode, 'hs', 'hillshade-shadow-color'), t.hillshade[0]);
    assert.equal(paintOf(mode, 'forest-edge', 'line-color'), t.forestEdge);
    assert.equal((buildStyle(mode, defaultState('3d'), ORIGIN) as unknown as { sky: Record<string, string> }).sky['sky-color'], t.sky);
  }
  assert.equal(mapTokens('day').bg, '#e9e6cf'); assert.equal(mapTokens('night').water, '#1d527f'); assert.equal(mapTokens('sun').level.extreme[1], '#000000');
});

test('levels paint the forest by level; Sunlight hatch is black and full strength', () => {
  const on: StyleState = { ...defaultState('3d'), screen: 'forecast', levelsReady: true };
  for (const mode of MODES) {
    const t = mapTokens(mode);
    assert.deepEqual(paintOf(mode, 'forest-tint', 'fill-color', on), ['match', ['get', 'level'], 'moderate', t.level.moderate[0], 'high', t.level.high[0], 'extreme', t.level.extreme[0], t.fland[0]]);
    assert.deepEqual(paintOf(mode, 'forest-pat', 'fill-opacity', on), ['match', ['get', 'level'], 'moderate', t.level.moderate[3], 'high', t.level.high[3], t.level.extreme[3]]);
  }
  assert.equal(mapTokens('sun').level.high[3], 1);
  // no levels while loading, failed or not issued
  assert.equal(paintOf('day', 'area-lv', 'line-opacity', { ...on, levelsReady: false }), 0);
});

test('choosing an area dims every other area to 20 percent (hatch 25, frame 30)', () => {
  assert.equal(DIM.tint, 0.2);
  const st: StyleState = { ...defaultState('3d'), screen: 'forecast', levelsReady: true, area: 39164 };
  assert.deepEqual(focus(1, st), ['case', ['==', ['get', 'area'], 39164], 1, ['*', 1, 0.2]]);
  assert.equal(focus(1, { screen: 'forecast', area: null }), 1);
  const fill = paintOf('day', 'forest-tint', 'fill-opacity', st) as unknown[];
  assert.equal(fill[0], 'case'); assert.deepEqual(fill[3], ['*', fill[2], 0.2]);
  assert.deepEqual((paintOf('day', 'forest-pat', 'fill-opacity', st) as unknown[])[3], ['*', (paintOf('day', 'forest-pat', 'fill-opacity', st) as unknown[])[2], 0.25]);
  assert.deepEqual((paintOf('day', 'area-lv', 'line-opacity', st) as unknown[])[3], ['*', 1, 0.3]);
  assert.deepEqual((paintOf('day', 'area-lv-case', 'line-opacity', st) as unknown[])[3], ['*', 0.85, 0.2]);
  assert.deepEqual((paintOf('day', 'word', 'text-opacity', st) as unknown[])[3], ['*', 1, 0.35]);
  assert.deepEqual((paintOf('day', 't-tint', 'fill-opacity', { ...st, view: '2d' }) as unknown[])[3], ['*', (paintOf('day', 't-tint', 'fill-opacity', st) as unknown[])[2], 0.12]);
});

test('3D has terrain at 1.6; 2D has the sheet layers and no terrain', () => {
  const d3 = buildStyle('day', defaultState('3d'), ORIGIN) as unknown as { terrain?: { exaggeration: number }; layers: Array<{ id: string; layout: { visibility: string } }> };
  const d2 = buildStyle('day', defaultState('2d'), ORIGIN) as unknown as typeof d3;
  assert.equal(d3.terrain?.exaggeration, 1.6); assert.equal(d2.terrain, undefined);
  const vis = (s: typeof d3, id: string) => s.layers.find(l => l.id === id)!.layout.visibility;
  assert.equal(vis(d3, 'forest-tint'), 'visible'); assert.equal(vis(d3, 't-forest'), 'none');
  assert.equal(vis(d2, 'forest-tint'), 'none'); assert.equal(vis(d2, 't-forest'), 'visible'); assert.equal(vis(d2, 'town'), 'none'); assert.equal(vis(d2, 't-town'), 'visible');
  assert.equal(paintOf('day', 'hs', 'hillshade-exaggeration', defaultState('2d')), 0.5 * 0.75);
  assert.equal(paintOf('day', 'hs', 'hillshade-exaggeration', defaultState('3d')), 0.5);
});

test('layer switches hide water, roads and contours', () => {
  const st = defaultState('2d'); st.layers = { ...st.layers, water: false, roads: false, contours: false };
  for (const id of ['lake', 'river', 'roads', 'roads-case', 'track', 't-ctr-r', 't-ctr-f', 't-ctr-lab', 't-ctr-lab-f']) assert.equal(visibility(id, st), 'none', id);
  assert.equal(visibility('roads', defaultState('2d')), 'visible');
});

test('unconfirmed and spread paints come from the tokens', () => {
  const sp: StyleState = { ...defaultState('3d'), screen: 'spread', burned: true };
  assert.equal(paintOf('night', 'band-fill', 'fill-opacity', sp), 0.5); assert.equal(paintOf('night', 'burned-pat', 'fill-opacity', sp), 0.85);
  assert.equal(paintOf('day', 'burned-pat', 'fill-opacity', defaultState('3d')), 0);
  assert.deepEqual(paintOf('night', 'band-fill', 'fill-color'), ['match', ['get', 'band'], 3, '#d42a40', 2, '#ec6f12', '#f2c12e']);
  assert.equal(mapTokens('night').unconf, '#7e9dff');
});
