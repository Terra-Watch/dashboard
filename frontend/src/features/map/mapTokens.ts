// Map colours: the natural map and fire meaning per mode (BUILD_SPEC.md 1.4, 1.5). Values come from src/ui/tokens.dtcg.json (written by scripts/palette.mjs from concept A).
import tokens from '../../ui/tokens.dtcg.json' with { type: 'json' };

export type MapMode = 'day' | 'night' | 'sun';
export type LevelKey = 'moderate' | 'high' | 'extreme';
/** [colour, opacity] */
export type Tint = [string, number];
/** [fill, hatch ink, fill opacity, hatch opacity] */
export type LevelTuple = [string, string, number, number];

export type MapTokens = {
  mode: MapMode;
  bg: string; sky: string; water: string; waterLine: string; forestEdge: string; road: string; roadCasing: string; town: string; halo: string;
  mInk: string; mPaper: string; unconf: string; contour: string; tree: string; burned: string;
  relief: Array<[number, string]>; reliefOpacity: number;
  hillshade: [shadow: string, highlight: string, accent: string, exaggeration: number];
  farm: Tint; grass: Tint; wood: Tint; urban: Tint; fland: Tint;
  level: Record<LevelKey, LevelTuple>;
  band: Record<1 | 2 | 3, [fill: string, dotInk: string]>;
};

const TOKENS = tokens as unknown as Record<MapMode, { map: Record<string, any>; levels: Record<LevelKey, LevelTuple>; bands: Record<'band1' | 'band2' | 'band3', [string, string]> }>;
const col = (m: Record<string, any>, key: string): string => m[key].$value;

export function mapTokens(mode: MapMode): MapTokens {
  const { map: m, levels, bands } = TOKENS[mode];
  return {
    mode,
    bg: col(m, 'bg'), sky: col(m, 'sky'), water: col(m, 'water'), waterLine: col(m, 'waterLine'), forestEdge: col(m, 'forestEdge'), road: col(m, 'road'), roadCasing: col(m, 'roadCasing'),
    town: col(m, 'town'), halo: col(m, 'halo'), mInk: col(m, 'mInk'), mPaper: col(m, 'mPaper'), unconf: col(m, 'unconf'), contour: col(m, 'contour'), tree: col(m, 'tree'),
    burned: mode === 'night' ? '#e6e6e6' : '#111111',   // 1.5: burned hatch ink
    relief: m.relief, reliefOpacity: m.reliefOpacity, hillshade: m.hillshade,
    farm: m.farm, grass: m.grass, wood: m.wood, urban: m.urban, fland: m.forestLand,
    level: levels, band: { 1: bands.band1, 2: bands.band2, 3: bands.band3 },
  };
}

/** The mode the page shows now: the forced `data-theme`, else the device (system never gives Sunlight). */
export function currentMode(): MapMode {
  if (typeof document === 'undefined') return 'day';
  const forced = document.documentElement.getAttribute('data-theme');
  if (forced === 'day' || forced === 'night' || forced === 'sun') return forced;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
}

/** Colours of the point symbols and overlay shapes, read from the page tokens. Chrome is neutral on purpose: meaning is told by shape and words. */
export type MapColors = Record<'boundary' | 'halo' | 'text' | 'muted' | 'danger' | 'warn' | 'ok' | 'unconfirmed' | 'action' | 'surface' | 'onAction' | 'ember' | 'outlook1' | 'outlook2' | 'outlook3' | 'outlook4' | 'outlook5', string>;

const PAGE_VARS: Record<Exclude<keyof MapColors, `outlook${number}`>, string> = {
  boundary: '--c-line2', halo: '--c-panel', text: '--c-ink', muted: '--c-ink2', danger: '--c-ink', warn: '--c-ink', ok: '--c-ink', unconfirmed: '--unconf', action: '--c-sel', surface: '--c-panel', onAction: '--c-sel-ink', ember: '--c-ink',
};
// Fallback dots of the older risk-point layer: a yellow to red ramp, the same in every mode.
const OUTLOOK = { outlook1: '#ffffb2', outlook2: '#fecc5c', outlook3: '#fd8d3c', outlook4: '#f03b20', outlook5: '#bd0026' };

export function readMapColors(): MapColors {
  const style = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const read = (token: string) => style?.getPropertyValue(token).trim() || 'currentColor';
  return { ...Object.fromEntries(Object.entries(PAGE_VARS).map(([key, token]) => [key, read(token)])), ...OUTLOOK } as MapColors;
}
