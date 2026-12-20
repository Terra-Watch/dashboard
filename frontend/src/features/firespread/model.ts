export type Summary = { bearing: string; bearing_deg: number; cover: 'tree' | 'shrub' | 'grass' | 'crop'; cover_share: number; uphill_share: number | null; slope_deg: number };
export type BandFacts = { area_km2: number; people: number; cover: Record<string, number> };
export type Place = { name: string; kind: string; band: number; distance_km: number; bearing: string; lon: number; lat: number };
export type Affected = { bands: Record<string, BandFacts>; places: { by_band: Record<string, Record<string, number>> }; nearest_settlement: Place | null; roads_in_bands: number; road_names: string[]; models: number };
export type Horizon = { file: string; burned_file?: string; places_file?: string; roads_file?: string; cells_scored: number; bands: Record<string, number>; summary?: Summary; affected?: Affected };
export type Check = { burned_km2: number; top_band_km2: number; top_band_capture: number; top_band_precision: number; nearest_capture: number; three_bands_km2: number; three_bands_capture: number };
export type Fire = { check?: Check; place?: { name: string; kind: string; distance_km: number; bearing: string } | null; event: string; lat: number; lon: number; state?: string; n_detections: number; first_detection: string; last_detection: string; frp_sum: number; horizons?: Record<string, Horizon>; degraded?: string[] };
export type Overall = { fires: number; burned_km2_median: number; top_band_km2_median: number; top_band_capture_median: number; nearest_capture_median: number; share_capture_80: number; share_capture_under_30: number; share_better_than_nearest: number; three_bands_km2_median: number; three_bands_capture_median: number };
export type Skill = { horizons: Record<string, { model_iou: number; baseline_iou: number; model_direction_auc: number; baseline_direction_auc: number; cases: number }>; source?: string; check?: Overall };
export type Run = { run: string; mode: 'replay' | 'live'; at: string; model_tag?: string; outlook?: string; fires: Fire[]; note: string; skill: Skill | null; not_ranked?: number };
type Ring = Array<[number, number]>;
type Geom = { type: string; coordinates: unknown };
/** A run file as the backend serves it: a GeoJSON collection (bands carry `properties.band`). Drawn by the map as it is, never redrawn into other shapes. */
export type RunGeo = { type: 'FeatureCollection'; features: Array<{ type: 'Feature'; properties: Record<string, unknown>; geometry: Geom }> };

/** Band 3 (highest) is drawn strongest, band 1 lightest. Colour is never the only cue: the reading also lists the bands in words. */
export const BAND_ORDER = [3, 2, 1] as const;

const polygonsOf = (g: Geom): Ring[][] => (g.type === 'MultiPolygon' ? (g.coordinates as Ring[][]) : g.type === 'Polygon' ? [g.coordinates as Ring[]] : []);
function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Inside a polygon or multipolygon: in the outer ring and not in a hole. */
export function inGeom(lon: number, lat: number, g: Geom): boolean {
  return polygonsOf(g).some(([outer, ...holes]) => outer && inRing(lon, lat, outer) && !holes.some(h => inRing(lon, lat, h)));
}
/** The highest band a point lies in (3, 2 or 1), or 0 outside all three. */
export function bandAt(bands: RunGeo, lon: number, lat: number): 0 | 1 | 2 | 3 {
  for (const b of BAND_ORDER) if (bands.features.some(f => f.properties.band === b && inGeom(lon, lat, f.geometry))) return b;
  return 0;
}
export const burnedAt = (burned: RunGeo, lon: number, lat: number): boolean => burned.features.some(f => inGeom(lon, lat, f.geometry));

/** The point `km` away from `from` in direction `deg` (spherical earth; the ground section's ends). */
export function destination(from: [number, number], deg: number, km: number): [number, number] {
  const R = 6371, d = km / R, b = (deg * Math.PI) / 180, la = (from[1] * Math.PI) / 180, lo = (from[0] * Math.PI) / 180;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [(lo2 * 180) / Math.PI, (la2 * 180) / Math.PI];
}

/** The corners of every ring of a collection, for fitting the map. */
export function cornersOf(g: RunGeo): Array<{ lat: number; lon: number }> {
  return g.features.flatMap(f => polygonsOf(f.geometry).flatMap(poly => poly[0].map(([lon, lat]) => ({ lat, lon }))));
}

type T = (key: string, fallback: string, opts?: Record<string, unknown>) => string;
const pct = (x: number): number => Math.round(x * 100);

/** One fire: how much of what burned the top band covered, against choosing the cells nearest the fire first over the same area. A big fire is said plainly to be bigger than the band. */
export function compareWords(c: Check, t: T): string[] {
  const head = c.top_band_capture >= 0.3
    ? t('outlook.cmp_good', 'Of the {{burned}} km² that burned, the top band ({{top}} km²) covers {{pct}}%. Choosing the cells nearest the fire first, over the same area, would have covered {{near}}%.', { burned: c.burned_km2, top: c.top_band_km2, pct: pct(c.top_band_capture), near: pct(c.nearest_capture) })
    : t('outlook.cmp_big', 'A large fire: {{burned}} km² burned, much more than the top band ({{top}} km²). The top band covers {{pct}}% of it, the three bands together ({{b3}} km²) {{pct3}}%.', { burned: c.burned_km2, top: c.top_band_km2, pct: pct(c.top_band_capture), b3: c.three_bands_km2, pct3: pct(c.three_bands_capture) });
  return [head, t('outlook.cmp_precision', '{{pct}}% of the top band burned.', { pct: pct(c.top_band_precision) })];
}

/** All test fires: what a typical fire looks like against the outlook, including how often it falls short. */
export function overallWords(o: Overall, t: T): string[] {
  return [
    t('outlook.all_head', 'Across all {{n}} test fires from 2025, a typical fire burned {{burned}} km². The top band (about {{top}} km²) covered {{cap}}% of it; choosing the nearest cells first covered {{near}}%.', { n: o.fires, burned: o.burned_km2_median, top: o.top_band_km2_median, cap: pct(o.top_band_capture_median), near: pct(o.nearest_capture_median) }),
    t('outlook.all_spread', 'It covered 80% or more of what burned in {{hi}}% of the fires and under 30% in {{lo}}%, mostly large fires that burned more than the band holds. It did better than nearest-first in {{better}}% of the fires.', { hi: pct(o.share_capture_80), lo: pct(o.share_capture_under_30), better: pct(o.share_better_than_nearest) }),
    t('outlook.all_three', 'The three bands together (about {{b3}} km²) covered {{c3}}% of what burned, but that area is several times what a typical fire burns, so it is a ranking and not a forecast of the burned area.', { b3: o.three_bands_km2_median, c3: pct(o.three_bands_capture_median) }),
  ];
}

/** A live run older than this is marked old: the job runs twice a day. */
export const STALE_H = 36;
export const isStale = (at: string, now: number = Date.now()): boolean => now - new Date(at.replace(' ', 'T')).getTime() > STALE_H * 3_600_000;

/** The fire's name: the nearest named place ("near Bussapur"), else the coordinates. The state is a separate fact, never the place. */
export function fireTitle(f: Pick<Fire, 'place' | 'lat' | 'lon'>, t: T): string {
  return f.place ? t('outlook.near', 'near {{name}}', { name: f.place.name }) : `${f.lat.toFixed(2)}°N ${f.lon.toFixed(2)}°E`;
}

/** The check line of the Spread outlook reading (concept A `checkText`). With "What burned" off: how the top band did on every test fire. On: this fire.
 * A fire that burned much more than the top band holds says so; one that burned less is not told "far more". */
export function checkLine(on: boolean, check: Check | undefined, overall: Overall | undefined, t: T): string {
  if (on && check) {
    return check.burned_km2 > check.top_band_km2 * 1.5
      ? t('outlook.chk_big', 'It burned {{burned}} km², far more than the top band holds ({{top}} km²): the band held {{cap}} % of it, and {{prec}} % of the band burned.', { burned: check.burned_km2, top: check.top_band_km2, cap: pct(check.top_band_capture), prec: pct(check.top_band_precision) })
      : t('outlook.chk_small', 'It burned {{burned}} km². The top band ({{top}} km²) held {{cap}} % of it, and {{prec}} % of the band burned.', { burned: check.burned_km2, top: check.top_band_km2, cap: pct(check.top_band_capture), prec: pct(check.top_band_precision) });
  }
  return overall
    ? t('outlook.chk_all', 'On all {{n}} test fires of 2025 the top band held {{cap}} % of what burned (median). Turn on to check this fire.', { n: overall.fires, cap: pct(overall.top_band_capture_median) })
    : t('outlook.chk_none', 'The check on test fires is not available for this run.');
}

/** Where the nearest settlement lies against the bands, in words. */
export function bandWords(band: number, t: T): string {
  return band === 3 ? t('outlook.in_top', 'lies in the top band') : band === 2 ? t('outlook.in_mid', 'lies in the middle band') : band === 1 ? t('outlook.in_low', 'lies in the lowest band') : t('outlook.in_none', 'lies outside the three bands');
}
