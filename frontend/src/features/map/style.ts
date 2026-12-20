// The one map style (BUILD_SPEC.md 4.1): concept A's layer list (docs/redesign/v2/concept-a.html L536-595) with the paints of the mode and screen state
// (applyTheme L639-678, paintLevels L619-638, screenPaint L702-714). Every source is this site's own: PMTiles archives and fonts under /tiles and /map.
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import { mapTokens, type LevelKey, type MapMode } from './mapTokens.ts';

export type { StyleSpecification };
export type ViewMode = '3d' | '2d';
export type GroundKey = 'levels' | 'names' | 'water' | 'roads' | 'contours' | 'stations' | 'cut';
export type Screen = 'forecast' | 'spread' | 'around' | 'stations' | 'ops';
export type StyleState = {
  view: ViewMode;
  layers: Record<GroundKey, boolean>;
  screen: Screen;
  /** The forecast has levels to paint (not loading, empty or failed). */
  levelsReady: boolean;
  /** The area the person chose; every other area steps back. */
  area: number | null;
  /** "What burned" is on (spread outlook). */
  burned: boolean;
};

export const DEFAULT_LAYERS: Record<GroundKey, boolean> = { levels: true, names: true, water: true, roads: true, contours: true, stations: true, cut: true };
export const defaultState = (view: ViewMode): StyleState => ({ view, layers: { ...DEFAULT_LAYERS }, screen: 'ops', levelsReady: false, area: null, burned: false });

export const BASEMAP_URL = '/tiles/resq-basemap.pmtiles';
export const DEM_URL = '/tiles/dem.pmtiles';
/** Factors applied to every area except the chosen one (L617, L622-636). */
export const DIM = { tint: 0.2, hatch: 0.25, frame: 0.3, frameCase: 0.2, words: 0.35, sheetTint: 0.12, sheetOver: 0.14 } as const;
export const TERRAIN_EXAGGERATION = 1.6;
const EMPTY = { type: 'FeatureCollection', features: [] };
const ATTRIBUTION = 'Terrain: Copernicus GLO-30 or SRTM via Terrain Tiles (AWS Open Data). Map: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, <a href="https://protomaps.com">Protomaps</a>.';

type Layer = Record<string, any> & { id: string; type: string };
const V2 = { visibility: 'none' };
const kinds = (...k: string[]) => ['in', ['get', 'kind'], ['literal', k]];
const poly = { 'fill-antialias': false };
const idx = ['==', ['get', 'level'], 1];   // maplibre-contour: level 1 is the major (index) line
const notNone = ['!', ['in', ['get', 'level'], ['literal', ['none', 'unscored']]]];   // rated above None

/** The layer list in drawing order (L536-595). Paints that depend on the mode or the screen are added by `styleProps`. */
export const BASE_LAYERS: Layer[] = [
  { id: 'bg', type: 'background' },
  { id: 'cr', type: 'color-relief', source: 'demhs' },
  { id: 'lc-farm', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: kinds('farmland'), paint: poly },
  { id: 'lu-farm', type: 'fill', source: 'osm', 'source-layer': 'landuse', filter: kinds('farmland'), paint: poly },
  { id: 'lc-grass', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: kinds('grassland'), paint: poly },
  { id: 'lu-scrub', type: 'fill', source: 'osm', 'source-layer': 'landuse', filter: kinds('scrub'), paint: poly },
  { id: 'lc-wood', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: kinds('forest'), paint: poly },
  { id: 'lu-wood', type: 'fill', source: 'osm', 'source-layer': 'landuse', filter: kinds('forest', 'wood', 'nature_reserve', 'national_park'), paint: poly },
  { id: 'lu-urban', type: 'fill', source: 'osm', 'source-layer': 'landuse', filter: kinds('residential', 'industrial', 'military'), paint: poly },
  { id: 'lc-urban', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: kinds('urban_area'), paint: poly },
  { id: 'hs', type: 'hillshade', source: 'demhs', paint: { 'hillshade-illumination-direction': 315, 'hillshade-illumination-anchor': 'map' } },
  { id: 'lake', type: 'fill', source: 'osm', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'] },
  { id: 'river', type: 'line', source: 'osm', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.7, 11, 2], 'line-opacity': 0.95 } },
  { id: 'forest-tint', type: 'fill', source: 'forest', paint: poly },
  { id: 'forest-pat', type: 'fill', source: 'forest', filter: notNone, paint: { 'fill-pattern': ['concat', 'p-', ['get', 'level']], 'fill-antialias': false } },
  { id: 'contour', type: 'line', source: 'contours', 'source-layer': 'contours', minzoom: 10, paint: { 'line-width': ['case', idx, 0.9, 0.4], 'line-opacity': 0 } },
  { id: 'forest-edge', type: 'line', source: 'forest', minzoom: 9.5, paint: { 'line-width': 0.8, 'line-dasharray': [3, 2], 'line-opacity': 0.7 } },
  { id: 'roads-case', type: 'line', source: 'osm', 'source-layer': 'roads', filter: kinds('major_road', 'highway'), paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 2, 11, 4.4] } },
  { id: 'roads', type: 'line', source: 'osm', 'source-layer': 'roads', filter: kinds('major_road', 'highway'), paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.9, 11, 2.4] } },
  { id: 'track', type: 'line', source: 'tracks', minzoom: 11, paint: { 'line-width': 1.1, 'line-dasharray': [4, 2] } },
  /* the 2D sheet */
  { id: 't-forest', type: 'fill', source: 'forest', layout: V2, paint: { 'fill-pattern': 't-trees', 'fill-antialias': false, 'fill-opacity': 0.8 } },
  { id: 't-forest-edge', type: 'line', source: 'forest', layout: V2, minzoom: 9, paint: { 'line-width': 0.6, 'line-dasharray': [1, 2] } },
  { id: 't-ctr-r', type: 'line', source: 'ctrRegion', 'source-layer': 'contours', maxzoom: 11, layout: V2, paint: { 'line-width': ['case', idx, 1.1, 0.45], 'line-opacity': 0.85 } },
  { id: 't-ctr-f', type: 'line', source: 'contours', 'source-layer': 'contours', minzoom: 11, layout: V2, paint: { 'line-width': ['case', idx, 1.1, 0.45], 'line-opacity': 0.85 } },
  { id: 't-tint', type: 'fill', source: 'forest', filter: notNone, layout: V2, paint: poly },
  { id: 't-over', type: 'fill', source: 'forest', filter: notNone, layout: V2, paint: { 'fill-pattern': ['concat', 'o-', ['get', 'level']], 'fill-antialias': false } },
  { id: 'forest-unscored', type: 'fill', source: 'forest', filter: ['==', ['get', 'level'], 'unscored'], paint: poly },   // grey over the forest, both views
  { id: 't-b-fill', type: 'fill', source: 'bands', layout: V2, paint: { 'fill-pattern': ['concat', 'p-band', ['to-string', ['get', 'band']]], 'fill-opacity': 0 } },
  { id: 't-b-tint', type: 'fill', source: 'bands', layout: V2, paint: { 'fill-opacity': 0 } },
  { id: 't-b-edge', type: 'line', source: 'bands', layout: V2, paint: { 'line-width': ['match', ['get', 'band'], 3, 2.4, 2, 1.4, 1], 'line-opacity': 0 } },
  { id: 't-burn', type: 'fill', source: 'burned', layout: V2, paint: { 'fill-pattern': 'p-burned', 'fill-opacity': 0 } },
  { id: 't-burn-edge', type: 'line', source: 'burned', layout: V2, paint: { 'line-width': 2, 'line-dasharray': [1, 1], 'line-opacity': 0 } },
  { id: 't-start', type: 'fill', source: 'start', layout: V2, paint: { 'fill-opacity': 0 } },
  { id: 't-look-fill', type: 'fill', source: 'look', layout: V2, paint: { 'fill-pattern': 'p-look', 'fill-opacity': 0 } },
  { id: 't-look', type: 'line', source: 'look', layout: V2, paint: { 'line-width': 2, 'line-opacity': 0 } },
  /* both drawings */
  { id: 'area-hit', type: 'fill', source: 'areas', paint: { 'fill-color': '#000', 'fill-opacity': 0 } },
  { id: 'area-lv-case', type: 'line', source: 'areas', filter: notNone, paint: { 'line-width': 5, 'line-opacity': 0 } },
  { id: 'area-lv', type: 'line', source: 'areas', filter: notNone, paint: { 'line-width': 2.4, 'line-opacity': 0 } },
  { id: 'area-edge', type: 'line', source: 'areas', paint: {} },
  { id: 'look', type: 'line', source: 'look', paint: { 'line-width': 2, 'line-dasharray': [2, 1.2] } },
  { id: 'band-fill', type: 'fill', source: 'bands', paint: { 'fill-opacity': 0, 'fill-antialias': false } },
  { id: 'band-pat', type: 'fill', source: 'bands', paint: { 'fill-pattern': ['concat', 'p-band', ['to-string', ['get', 'band']]], 'fill-opacity': 0 } },
  { id: 'band-edge', type: 'line', source: 'bands', paint: { 'line-width': ['match', ['get', 'band'], 3, 2.2, 1.2], 'line-opacity': 0 } },
  { id: 'burned-pat', type: 'fill', source: 'burned', paint: { 'fill-pattern': 'p-burned', 'fill-opacity': 0 } },
  { id: 'burned-edge', type: 'line', source: 'burned', paint: { 'line-width': 2, 'line-dasharray': [1, 1], 'line-opacity': 0 } },
  { id: 'start', type: 'fill', source: 'start', paint: { 'fill-opacity': 0 } },
  { id: 'start-edge', type: 'line', source: 'start', paint: { 'line-width': 1.5, 'line-opacity': 0 } },
  { id: 'rtt-poke', type: 'line', source: 'cutline', layout: { visibility: 'none' }, paint: { 'line-opacity': 0 } },
  { id: 'look-fill', type: 'fill', source: 'look', paint: { 'fill-pattern': 'p-look', 'fill-opacity': 0 } },
  { id: 'cut', type: 'line', source: 'cutline', paint: { 'line-width': 2.6, 'line-opacity': 0.95 }, layout: { 'line-cap': 'butt', 'line-join': 'round' } },
  { id: 'cut-hi', type: 'line', source: 'cutline', paint: { 'line-width': 1, 'line-dasharray': [3, 3] } },
  { id: 't-ctr-lab', type: 'symbol', source: 'ctrRegion', 'source-layer': 'contours', maxzoom: 11, filter: idx, layout: { ...V2, 'symbol-placement': 'line', 'text-field': ['to-string', ['get', 'ele']], 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'symbol-spacing': 340 }, paint: { 'text-halo-width': 2 } },
  { id: 't-ctr-lab-f', type: 'symbol', source: 'contours', 'source-layer': 'contours', minzoom: 11, filter: idx, layout: { ...V2, 'symbol-placement': 'line', 'text-field': ['to-string', ['get', 'ele']], 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'symbol-spacing': 300 }, paint: { 'text-halo-width': 2 } },
  { id: 't-vil', type: 'symbol', source: 'villages', minzoom: 10.5, layout: { ...V2, 'text-field': ['concat', '□ ', ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-anchor': 'left', 'text-offset': [-0.35, 0] }, paint: { 'text-halo-width': 2 } },
  { id: 't-town', type: 'symbol', source: 'osm', 'source-layer': 'places', filter: ['==', ['get', 'kind'], 'locality'], layout: { ...V2, 'text-field': ['upcase', ['get', 'name']], 'text-font': ['Noto Sans Medium'], 'text-size': 11.5, 'text-letter-spacing': 0.12 }, paint: { 'text-halo-width': 2.2 } },
  { id: 't-word', type: 'symbol', source: 'words', layout: { ...V2, 'text-field': ['get', 'word'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 6, 10.5, 8, 13, 10, 20], 'text-letter-spacing': 0.06, 'text-padding': 1 }, paint: { 'text-halo-width': 2.6 } },
  { id: 'vil', type: 'symbol', source: 'villages', minzoom: 10.5, layout: { 'text-field': ['concat', '■ ', ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-anchor': 'left', 'text-offset': [-0.3, 0] }, paint: { 'text-halo-width': 1.6 } },
  { id: 'town', type: 'symbol', source: 'osm', 'source-layer': 'places', filter: ['==', ['get', 'kind'], 'locality'], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11.5, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.4 }, paint: { 'text-halo-width': 1.4 } },
  { id: 'word', type: 'symbol', source: 'words', layout: { 'text-field': ['get', 'word'], 'text-font': ['Noto Sans Medium'], 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 13, 9, 20, 11, 28], 'text-pitch-alignment': 'map', 'text-rotation-alignment': 'map', 'text-letter-spacing': 0.08, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-halo-width': 2.4 } },
];

export const STYLE_LAYER_IDS = BASE_LAYERS.map(l => l.id);
/** Drawn only in 3D: replaced by the `t-` layers on the 2D sheet (G3, L599). */
const UNSCORED = '#9a9a94';   // a real grey: a darkened tint reads as a heavier forest, not as "no rating"
const ONLY_3D = new Set(['forest-tint', 'forest-pat', 'contour', 'band-fill', 'band-pat', 'band-edge', 'burned-pat', 'burned-edge', 'start', 'start-edge', 'look-fill', 'town', 'vil', 'word', 'area-lv', 'area-lv-case']);
const ONLY_2D = new Set(STYLE_LAYER_IDS.filter(id => id.startsWith('t-')));
const CONTOUR_2D = ['t-ctr-r', 't-ctr-f', 't-ctr-lab', 't-ctr-lab-f'];

type Prop = [id: string, kind: 'paint' | 'layout', name: string, value: unknown];

/** Visibility of every layer for a view and the layer switches (layerVis, L726-730). */
export function visibility(id: string, st: StyleState): 'visible' | 'none' {
  if (id === 'rtt-poke') return 'none';
  const view = ONLY_2D.has(id) ? st.view === '2d' : ONLY_3D.has(id) ? st.view === '3d' : true;
  const on = id === 'lake' || id === 'river' ? st.layers.water : id === 'roads' || id === 'roads-case' || id === 'track' ? st.layers.roads : CONTOUR_2D.includes(id) ? st.layers.contours : true;
  return view && on ? 'visible' : 'none';
}

/** One level expression per property; with an area chosen, every other area is multiplied by `dim` (focus, L617). */
export const focus = (expr: unknown, st: Pick<StyleState, 'screen' | 'area'>, dim: number = DIM.tint): unknown =>
  st.area !== null && st.screen === 'forecast' ? ['case', ['==', ['get', 'area'], st.area], expr, ['*', expr, dim]] : expr;
export const levelsOn = (st: StyleState): boolean => st.screen === 'forecast' && st.levelsReady && st.layers.levels;

/** Every paint and layout value that depends on the mode, the view or the screen. */
export function styleProps(mode: MapMode, st: StyleState): Prop[] {
  const T = mapTokens(mode), out: Prop[] = [];
  const paint = (id: string, name: string, v: unknown) => out.push([id, 'paint', name, v]);
  const lv = T.level, on = levelsOn(st), sp = st.screen === 'spread', is2d = st.view === '2d';
  const lvMatch = (i: 0 | 1 | 2 | 3) => ['match', ['get', 'level'], 'moderate', lv.moderate[i], 'high', lv.high[i], 'extreme', lv.extreme[i], T.fland[0]];
  const bandColor = (i: 0 | 1) => ['match', ['get', 'band'], 3, T.band[3][i], 2, T.band[2][i], T.band[1][i]];
  const sel = ['boolean', ['feature-state', 'sel'], false], hov = ['boolean', ['feature-state', 'hover'], false];

  for (const id of STYLE_LAYER_IDS) out.push([id, 'layout', 'visibility', visibility(id, st)]);

  paint('bg', 'background-color', T.bg);
  paint('cr', 'color-relief-color', ['interpolate', ['linear'], ['elevation'], ...T.relief.flat()]);
  paint('cr', 'color-relief-opacity', T.reliefOpacity);
  for (const [ids, [c, o]] of [[['lc-farm', 'lu-farm'], T.farm], [['lc-grass', 'lu-scrub'], T.grass], [['lc-wood', 'lu-wood'], T.wood], [['lc-urban', 'lu-urban'], T.urban]] as const) for (const id of ids) { paint(id, 'fill-color', c); paint(id, 'fill-opacity', o); }
  const [shadow, highlight, accent, exaggeration] = T.hillshade;
  paint('hs', 'hillshade-shadow-color', shadow); paint('hs', 'hillshade-highlight-color', highlight); paint('hs', 'hillshade-accent-color', accent); paint('hs', 'hillshade-exaggeration', exaggeration * (is2d ? 0.75 : 1));
  paint('lake', 'fill-color', T.water); paint('river', 'line-color', T.waterLine);
  paint('forest-edge', 'line-color', T.forestEdge); paint('t-forest-edge', 'line-color', T.tree);
  paint('roads-case', 'line-color', T.roadCasing); paint('roads', 'line-color', T.road); paint('roads', 'line-opacity', 1); paint('track', 'line-color', T.town);
  paint('contour', 'line-color', T.contour); paint('contour', 'line-opacity', sp && st.layers.contours ? 0.3 : 0);
  for (const id of ['t-ctr-r', 't-ctr-f']) paint(id, 'line-color', T.contour);
  for (const id of ['t-ctr-lab', 't-ctr-lab-f']) { paint(id, 'text-color', T.contour); paint(id, 'text-halo-color', T.halo); }
  for (const id of ['vil', 'town', 't-vil', 't-town']) { paint(id, 'text-color', T.town); paint(id, 'text-halo-color', T.halo); }

  /* levels (paintLevels) */
  paint('forest-tint', 'fill-color', on ? lvMatch(0) : T.fland[0]);
  paint('forest-tint', 'fill-opacity', on
    ? focus(['match', ['get', 'level'], 'none', T.fland[1], 'unscored', T.fland[1], 'moderate', lv.moderate[2], 'high', lv.high[2], lv.extreme[2]], st)
    : T.fland[1] * (st.screen === 'around' || st.screen === 'stations' ? 0.9 : 0.8));
  paint('forest-unscored', 'fill-color', UNSCORED); paint('forest-unscored', 'fill-opacity', on ? 0.85 : 0);
  paint('forest-pat', 'fill-opacity', on ? focus(['match', ['get', 'level'], 'moderate', lv.moderate[3], 'high', lv.high[3], lv.extreme[3]], st, DIM.hatch) : 0);
  paint('area-lv', 'line-color', lvMatch(0)); paint('area-lv', 'line-opacity', on ? focus(1, st, DIM.frame) : 0); paint('area-lv', 'line-width', 3.2);
  paint('area-lv-case', 'line-color', T.mPaper); paint('area-lv-case', 'line-opacity', on ? focus(0.85, st, DIM.frameCase) : 0); paint('area-lv-case', 'line-width', 6.5);
  paint('area-edge', 'line-color', T.mInk);
  paint('area-edge', 'line-width', ['case', sel, 3.4, hov, 2.2, 0.6]);
  paint('area-edge', 'line-opacity', on ? ['case', sel, 1, hov, 0.9, 0.32] : 0);
  for (const id of ['word', 't-word']) { paint(id, 'text-color', T.town); paint(id, 'text-halo-color', T.halo); paint(id, 'text-opacity', on && st.layers.names ? focus(1, st, DIM.words) : 0); }
  paint('t-tint', 'fill-color', lvMatch(0));
  paint('t-tint', 'fill-opacity', on ? focus(['match', ['get', 'level'], 'moderate', lv.moderate[2] * 0.7, 'high', lv.high[2] * 0.7, lv.extreme[2] * 0.7], st, DIM.sheetTint) : 0);
  paint('t-over', 'fill-opacity', on ? focus(1, st, DIM.sheetOver) : 0);

  /* the spread outlook, "what burned", looks and the ground section line (screenPaint) */
  paint('band-fill', 'fill-color', bandColor(0)); paint('band-fill', 'fill-opacity', sp ? 0.5 : 0); paint('band-pat', 'fill-opacity', sp ? 0.7 : 0);
  paint('band-edge', 'line-color', bandColor(1)); paint('band-edge', 'line-opacity', sp ? 0.95 : 0);
  paint('start', 'fill-color', T.mInk); paint('start', 'fill-opacity', sp ? 1 : 0); paint('start-edge', 'line-color', T.mPaper); paint('start-edge', 'line-opacity', sp ? 1 : 0);
  paint('burned-pat', 'fill-opacity', sp && st.burned ? 0.85 : 0); paint('burned-edge', 'line-color', T.mInk); paint('burned-edge', 'line-opacity', sp && st.burned ? 1 : 0);
  paint('t-b-fill', 'fill-opacity', sp ? 1 : 0); paint('t-b-tint', 'fill-color', bandColor(0)); paint('t-b-tint', 'fill-opacity', sp ? 0.35 : 0);
  paint('t-b-edge', 'line-color', T.band[3][1]); paint('t-b-edge', 'line-opacity', sp ? 1 : 0);
  paint('t-burn', 'fill-opacity', sp && st.burned ? 0.9 : 0); paint('t-burn-edge', 'line-color', T.town); paint('t-burn-edge', 'line-opacity', sp && st.burned ? 1 : 0);
  paint('t-start', 'fill-color', T.town); paint('t-start', 'fill-opacity', sp ? 1 : 0);
  const look = st.screen === 'around' || (st.screen === 'forecast' && st.area !== null);
  paint('look', 'line-color', T.mInk); paint('look', 'line-opacity', look ? 1 : 0); paint('t-look', 'line-color', T.town); paint('t-look', 'line-opacity', look ? 1 : 0);
  paint('look-fill', 'fill-opacity', st.screen === 'around' ? 0.16 : 0); paint('t-look-fill', 'fill-opacity', st.screen === 'around' ? 0.22 : 0);
  paint('cut', 'line-color', T.mInk); paint('cut', 'line-opacity', st.layers.cut ? 0.95 : 0); paint('cut-hi', 'line-color', T.mPaper); paint('cut-hi', 'line-opacity', st.layers.cut ? 1 : 0);
  return out;
}

const skyOf = (mode: MapMode) => { const s = mapTokens(mode).sky; return { 'sky-color': s, 'horizon-color': s, 'fog-color': s, 'sky-horizon-blend': 0.5, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85, 'atmosphere-blend': 0 }; };

/** The whole style for a mode and state. `origin` is the page's own origin; nothing else is ever requested. */
export function buildStyle(mode: MapMode, st: StyleState, origin: string = window.location.origin): StyleSpecification {
  const props = new Map<string, Prop[]>();
  for (const p of styleProps(mode, st)) props.set(p[0], [...(props.get(p[0]) ?? []), p]);
  const layers = BASE_LAYERS.map(l => {
    const own = props.get(l.id) ?? [];
    return { ...l, layout: { ...(l.layout ?? {}), ...Object.fromEntries(own.filter(p => p[1] === 'layout').map(p => [p[2], p[3]])) }, paint: { ...(l.paint ?? {}), ...Object.fromEntries(own.filter(p => p[1] === 'paint').map(p => [p[2], p[3]])) } };
  });
  const dem = (): any => ({ type: 'raster-dem', url: `pmtiles://${origin}${DEM_URL}`, tileSize: 256, encoding: 'terrarium', minzoom: 5, maxzoom: 10, bounds: [72.5, 8, 97.5, 33.5], attribution: ATTRIBUTION });
  const geo = { type: 'geojson', data: EMPTY };
  return {
    version: 8,
    glyphs: `${origin}/map/glyphs/{fontstack}/{range}.pbf`,
    sky: skyOf(mode),
    sources: {
      dem: dem(), demhs: dem(),
      osm: { type: 'vector', url: `pmtiles://${origin}${BASEMAP_URL}`, attribution: ATTRIBUTION },
      forest: geo, areas: geo, words: geo, bands: geo, burned: geo, start: geo, villages: geo, tracks: geo, look: geo, cutline: geo,
      // contour tiles are made in the browser by the lazy `tw-contour` protocol (contours.ts) and only asked for while a contour layer is drawn
      contours: { type: 'vector', tiles: ['tw-contour://local/{z}/{x}/{y}'], minzoom: 10, maxzoom: 12, bounds: [72.5, 8, 97.5, 33.5] },
      ctrRegion: { type: 'vector', tiles: ['tw-contour://region/{z}/{x}/{y}'], minzoom: 5, maxzoom: 11, bounds: [72.5, 8, 97.5, 33.5] },
    },
    layers,
    ...(st.view === '3d' ? { terrain: { source: 'dem', exaggeration: TERRAIN_EXAGGERATION } } : {}),
  } as unknown as StyleSpecification;
}

export type { LevelKey };

type Settable = { getLayer(id: string): unknown; setPaintProperty(id: string, name: string, value: unknown): unknown; setLayoutProperty(id: string, name: string, value: unknown): unknown; getTerrain(): unknown; setTerrain(t: unknown): unknown; triggerRepaint(): void };

/** Brings a built map to a mode and state without rebuilding it. */
export function syncStyle(map: Settable, mode: MapMode, st: StyleState): void {
  for (const [id, kind, name, value] of styleProps(mode, st)) {
    if (!map.getLayer(id)) continue;
    if (kind === 'paint') map.setPaintProperty(id, name, value); else map.setLayoutProperty(id, name, value);
  }
  if (st.view === '3d') map.setTerrain({ source: 'dem', exaggeration: TERRAIN_EXAGGERATION }); else if (map.getTerrain()) map.setTerrain(null);
  map.triggerRepaint();
  // shortcut: layers draped on terrain keep a cached texture after a paint change, so one hidden layer is toggled to force the redraw (concept A L604-612
  // flips it every frame); upgrade to a style revision bump if MapLibre exposes one.
  if (st.view === '3d' && map.getLayer('rtt-poke')) { map.setLayoutProperty('rtt-poke', 'visibility', 'visible'); requestAnimationFrame(() => map.setLayoutProperty('rtt-poke', 'visibility', 'none')); }
}
