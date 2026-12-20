import type { Rung } from '../../ui/ladder';

export type SymbolKind = 'signal' | 'report' | 'verified' | 'responding' | 'contained' | 'closed' | 'officer' | 'me' | 'task' | 'station_ok' | 'station_late' | 'station_off' | 'station_high' | 'signal_likely' | 'signal_source' | 'det_likely' | 'det_small' | 'village' | 'news';
export type MapPoint = { id: string; lat: number; lon: number; symbol: SymbolKind; label?: string; ageMinutes?: number };
export type MapPolygon = { id: string; ring: Array<[number, number]>; tone: 'forest' | 'wash_extreme' | 'wash_high' | 'wash_moderate' | 'wash_weak' | 'cell' | 'advisory' | 'warning' | 'envelope' | 'band' | 'observed' | 'fire' | 'grew' | 'dim' | 'foot' | 'footnew' | 'notice'; hour?: number; label?: string };
export type RiskCell = { id: number; lat: number; lon: number; rank_percentile: number; band: string; state: string };

export type FeatureCollection = { type: 'FeatureCollection'; features: Array<{ type: 'Feature'; id?: string | number; properties: Record<string, unknown>; geometry: { type: 'Point'; coordinates: [number, number] } | { type: 'Polygon'; coordinates: Array<Array<[number, number]>> } }> };

export const SYMBOL_OF_RUNG: Record<Rung, SymbolKind> = { signal: 'signal', report: 'report', verified: 'verified', responding: 'responding', contained: 'contained', closed: 'closed' };

/** Older satellite signals fade: full strength for the first hours, never below a visible floor. */
export function freshness(ageMinutes: number | undefined): number {
  if (ageMinutes === undefined || !Number.isFinite(ageMinutes)) return 1;
  return Math.max(0.35, 1 - ageMinutes / (72 * 60));
}

export function pointsToGeoJson(points: readonly MapPoint[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180).map(p => ({
      type: 'Feature', id: p.id, properties: { id: p.id, symbol: p.symbol, label: p.label ?? '', opacity: freshness(p.ageMinutes) },
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
    })),
  };
}

export function polygonsToGeoJson(polygons: readonly MapPolygon[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: polygons.filter(p => p.ring.length >= 3).map(p => {
      const ring = p.ring[0][0] === p.ring[p.ring.length - 1][0] && p.ring[0][1] === p.ring[p.ring.length - 1][1] ? p.ring : [...p.ring, p.ring[0]];
      return { type: 'Feature', id: p.id, properties: { id: p.id, tone: p.tone, hour: p.hour ?? 0, label: p.label ?? '' }, geometry: { type: 'Polygon', coordinates: [ring] } };
    }),
  };
}

export function boundsOf(points: ReadonlyArray<{ lat: number; lon: number }>): [[number, number], [number, number]] | null {
  const ok = points.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (!ok.length) return null;
  const lats = ok.map(p => p.lat), lons = ok.map(p => p.lon);
  const pad = ok.length === 1 ? 0.05 : 0.02;
  return [[Math.min(...lons) - pad, Math.min(...lats) - pad], [Math.max(...lons) + pad, Math.max(...lats) + pad]];
}

export function riskCellsToGeoJson(cells: readonly RiskCell[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: cells.filter(c => Number.isFinite(c.lat) && Number.isFinite(c.lon) && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180).map(c => ({
      type: 'Feature',
      id: c.id,
      properties: { id: c.id, rank_percentile: c.rank_percentile, band: c.band, state: c.state },
      geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
    })),
  };
}

/** Risk cells come as points (archived replay) or as small squares (live runs); the map draws a marker at the centre either way. */
export function cellCentre(g: { type: string; coordinates: any }): { lat: number; lon: number } {
  if (g.type === 'Point') return { lat: g.coordinates[1], lon: g.coordinates[0] };
  const ring: Array<[number, number]> = g.coordinates[0].slice(0, -1);
  return { lat: ring.reduce((a, c) => a + c[1], 0) / ring.length, lon: ring.reduce((a, c) => a + c[0], 0) / ring.length };
}

/* ---- forecast areas on the ground (BUILD_SPEC.md 4.1; concept A twmap.js L130-142) ---- */
export type GroundArea = { id: number; bbox: [number, number, number, number]; level: string; name: string; reliable?: boolean };
export type GroundFeatureCollection = { type: 'FeatureCollection'; features: Array<{ type: 'Feature'; id?: number; properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }> };
/** Forest land per 0.1 degree cell, keyed "lat,lon" by the cell centre; each value is a list of rings (public/forecast/forest_cells.json). */
export type ForestCells = Record<string, Array<Array<[number, number]>>>;

/** An area's cells are keyed by their centres, so the land an area covers is its bbox shifted half a cell south-west. */
export const cellBox = (bbox: readonly number[]): [number, number, number, number] => bbox.map(v => Math.round((v - 0.05) * 1000) / 1000) as [number, number, number, number];
export const areaCentre = (a: Pick<GroundArea, 'bbox'>): [number, number] => { const b = cellBox(a.bbox); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };

const box = (b: readonly number[]) => ({ type: 'Polygon', coordinates: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] });

/** Area frames: one box per area, feature id = area id. `area` repeats the id so every layer can dim the others with one expression. */
export function areaFeatures(areas: readonly GroundArea[]): GroundFeatureCollection {
  return { type: 'FeatureCollection', features: areas.map(a => ({ type: 'Feature', id: a.id, geometry: box(cellBox(a.bbox)), properties: { id: a.id, area: a.id, level: a.level, name: a.name.replace(/^near /, '') } })) };
}

/** The level word at each area's centre. */
export function wordFeatures(areas: readonly GroundArea[], wordOf: (level: string) => string): GroundFeatureCollection {
  return { type: 'FeatureCollection', features: areas.map(a => ({ type: 'Feature', geometry: { type: 'Point', coordinates: areaCentre(a) }, properties: { id: a.id, area: a.id, level: a.level, word: wordOf(a.level), name: a.name } })) };
}

/** Which area owns a forest cell (centre inside the area's bbox, upper edge excluded). */
export function areaOfCell(cell: string, areas: readonly GroundArea[]): GroundArea | undefined {
  const [la, lo] = cell.split(',').map(Number);
  return areas.find(a => lo >= a.bbox[0] - 1e-6 && lo < a.bbox[2] - 1e-6 && la >= a.bbox[1] - 1e-6 && la < a.bbox[3] - 1e-6);
}

/** Forest land of every area, tagged with the area's level. A cell no area covers is `unscored`, not `none`: it was never rated. With no areas at all nothing is being rated, and every cell is plain `none`. */
export function forestByArea(cells: ForestCells, areas: readonly GroundArea[]): GroundFeatureCollection {
  return {
    type: 'FeatureCollection',
    features: Object.entries(cells).map(([cell, rings]) => {
      const a = areaOfCell(cell, areas);
      return { type: 'Feature' as const, geometry: { type: 'MultiPolygon', coordinates: rings.map(r => [r]) }, properties: { cell, level: a ? a.level : areas.length ? 'unscored' : 'none', area: a ? a.id : -1, reliable: a ? a.reliable ?? true : true } };
    }),
  };
}

/* ---- the ground under a line (ground section) ---- */
const inRing = (lon: number, lat: number, ring: ReadonlyArray<[number, number]>): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** The key of the forest cell a point falls in ("lat,lon" of the 0.1 degree cell centre), or null when the point is not on forest land. */
export function forestAt(cells: ForestCells, lon: number, lat: number): string | null {
  const key = `${(Math.round(lat * 10) / 10).toFixed(1)},${(Math.round(lon * 10) / 10).toFixed(1)}`;
  return cells[key]?.some(ring => inRing(lon, lat, ring)) ? key : null;
}
