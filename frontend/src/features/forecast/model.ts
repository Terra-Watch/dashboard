/** Area forecast: the shapes the API returns and the small pure helpers both pages share (tested in unit/forecast.unit.ts).
 *  A level comes from the calibrated chance that a fire is detected in the area on the forecast day. It is not a ranking of areas against each other. */
import { cellBox, type MapPoint } from '../map/geojson.ts';

export type LevelId = 'none' | 'moderate' | 'high' | 'extreme';
export const LEVELS: readonly LevelId[] = ['extreme', 'high', 'moderate', 'none'];
export type Place = { name: string; kind: string; km: number; from_place: string | null } | null;
export type Look = { cell_id: number; lat: number; lon: number; chance: number; place: Place; inside?: { name: string; kind: string } | null };
export type Area = {
  id: number; name: string; state: string; lat: number; lon: number; bbox: [number, number, number, number]; cells: number;
  chance: number; expected_fires: number; usual_fires: number | null; usual_chance: number | null; level: LevelId; reliable: boolean;
  change?: number; look?: Look[]; fire_detected?: boolean; burning_now?: { likely?: number; known_source?: number; unconfirmed?: number };
};
export type Action = { id: string; min_chance: number; text: string };
export type Yesterday = { date: string; areas_with_fire: number; in_high_or_extreme: number; areas_rated_high_or_extreme: number; of_those_with_fire: number };
export type Outcome = Omit<Yesterday, 'date'>;
export type Forecast = {
  date: string; mode: 'live' | 'replay'; issued_at: string; levels: Array<{ id: LevelId; min_chance: number }>; actions: Action[]; label: string; model: Record<string, unknown>;
  week_of_year: number; areas: Area[]; summary: Record<LevelId, number>; areas_scored: number; scope: 'all' | 'community' | 'state'; note: string; yesterday?: Yesterday; outcome?: Outcome; fire_cells?: Array<[number, number, number?]>;   // lat, lon, share of the square that is forest land
};

type T = (key: string, fallback: string, opts?: Record<string, unknown>) => string;

export const levelRank = (l: LevelId): number => LEVELS.length - 1 - LEVELS.indexOf(l);
export const isActive = (a: Area): boolean => a.level !== 'none';

export function levelName(l: LevelId, t: T): string {
  return l === 'extreme' ? t('forecast.level_extreme', 'Extreme') : l === 'high' ? t('forecast.level_high', 'High') : l === 'moderate' ? t('forecast.level_moderate', 'Moderate') : t('forecast.level_none', 'None');
}

/** Chance in plain words, never the number (concept A twmap.js `inWords`; BUILD_SPEC 2.8). */
export function inWords(p: number): string {
  if (p >= 0.95) return 'almost certain';
  if (p >= 0.85) return 'about 9 in 10';
  if (p < 0.1) return 'under 1 in 10';
  return `about ${Math.max(1, Math.round(p * 10))} in 10`;
}

/** Expected new fires against the usual for this week, in words (twmap.js `vsUsual`). null when we have no usual for the area. */
export function vsUsual(expected: number, usual: number | null | undefined): string | null {
  if (usual === null || usual === undefined) return null;
  if (usual < 0.3) return expected < 0.3 ? 'quiet, as usual for this week' : 'more than usual for this week';
  const r = expected / usual;
  if (r >= 1.8) return `about ${Math.round(r)} times the usual for this week`;
  if (r >= 1.2) return 'more than usual for this week';
  if (r > 0.8) return 'about usual for this week';
  return 'less than usual for this week';
}

/** What the satellite has seen in the area in the last 24 hours, from the detection groups. null when nothing. Likely detections first; the others only as a note. */
export function burningWords(a: Area, t: T): string | null {
  const b = a.burning_now; if (!b) return null;
  const likely = b.likely ?? 0, other = (b.unconfirmed ?? 0) + (b.known_source ?? 0);
  if (!likely && !other) return null;
  return likely ? t('forecast.burning_likely', 'Burning now: {{n}} likely fire detections by satellite in the last 24 hours{{more}}.', { n: likely, more: other ? t('forecast.burning_more', ', and {{m}} more not confirmed', { m: other }) : '' })
    : t('forecast.burning_other', 'Satellite: {{m}} detections in the last 24 hours, none likely to be a forest fire.', { m: other });
}

export function changeWords(a: Area, t: T): string | null {
  if (a.change === undefined || Math.abs(a.change) < 0.05) return null;
  return a.change > 0 ? t('forecast.change_up_day', 'up from the day before') : t('forecast.change_down_day', 'down from the day before');
}

/** Actions suggested at this chance, each marked as triggered or not. The division edits its own table later; this is the default. */
export function actionsFor(a: Area, actions: Action[]): Array<Action & { on: boolean }> {
  return actions.map(x => ({ ...x, on: a.chance >= x.min_chance }));
}

/** A reason a person can check, from facts we have (season, change); never a guess about causes. */
export function seasonNote(a: Area, t: T): string | null {
  if (a.usual_chance === null || a.usual_chance === undefined) return null;
  const pct = Math.round(a.usual_chance * 100);
  return pct >= 20 ? t('forecast.season_note', 'In this week of the year there is a fire detected in this area on about {{pct}}% of days.', { pct }) : null;
}

/** Calendar day in India (UTC+5:30, no summer time), plus n days, as YYYY-MM-DD. The reader's own clock zone does not matter. */
export function istDay(now: Date = new Date(), plus = 0): string {
  const d = new Date(`${new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + plus); return d.toISOString().slice(0, 10);
}
export type DayKey = 'today' | 'tomorrow';
export type DayChoice = { key: DayKey; date: string; issued: boolean };
/** Today and tomorrow in India, each marked issued or not. Never stands another date in for a missing one. */
export function dayChoices(dates: string[], now: Date = new Date()): DayChoice[] {
  return (['today', 'tomorrow'] as const).map((key, i) => { const date = istDay(now, i); return { key, date, issued: dates.includes(date) }; });
}
/** Today when issued, else tomorrow when issued, else today (shown as not issued). */
export const defaultDay = (c: DayChoice[]): DayKey => (c.find(x => x.issued) ?? c[0]).key;
/** "Tue, 16 Dec" for a YYYY-MM-DD calendar day. */
export const shortDate = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export const bearingWord = (b: string | null): string => b ?? '';

export function placeLine(p: NonNullable<Place>): string {
  return `${p.name}${p.from_place ? ` · ${p.km} km ${p.from_place}` : ` · ${p.km} km`}`;
}

/** A short message to forward on WhatsApp or SMS to beat guards and village contacts. */
export function shareText(a: Area, date: string, dayName: string, t: T, actions: Action[]): string {
  const places = (a.look ?? []).map(l => l.place?.name).filter((n): n is string => !!n).slice(0, 4);
  const act = actionsFor(a, actions).filter(x => x.on).map(x => x.text);
  return [
    t('forecast.share_line', '{{day}}, {{date}} · {{name}}, {{state}}: fire danger is {{level}} ({{chance}} chance a fire is seen in the area).', { day: dayName, date, name: a.name, state: a.state, level: levelName(a.level, t), chance: inWords(a.chance) }),
    places.length ? t('forecast.share_places', 'Places to check: {{places}}.', { places: places.join(', ') }) : '',
    act.length ? act.join(' ') : '',
  ].filter(Boolean).join('\n');
}

/** Summary line for yesterday's record: of the areas rated High or Extreme, how many had a fire. */
export function recordWords(y: Yesterday | undefined, t: T): string | null {
  if (!y || !y.areas_rated_high_or_extreme) return null;
  return t('forecast.record_day', 'On {{date}}: a fire was detected in {{hit}} of the {{n}} areas rated High or Extreme, and {{found}} of the {{all}} areas with a fire were rated High or Extreme.', {
    date: y.date, hit: y.of_those_with_fire, n: y.areas_rated_high_or_extreme, found: y.in_high_or_extreme, all: y.areas_with_fire });
}

/** An archived day: what the satellite actually detected, against the levels the forecast gave. null when the day has no outcome (a live forecast). */
export function outcomeWords(o: Outcome | undefined, date: string, t: T): string | null {
  if (!o) return null;
  const share = o.areas_rated_high_or_extreme ? o.of_those_with_fire / o.areas_rated_high_or_extreme : null;   // said in words: no percentage is shown on this screen
  const missed = o.areas_with_fire - o.in_high_or_extreme;
  return t('forecast.outcome', 'What was detected on {{date}}: a fire was seen by satellite in {{all}} areas. Of the {{n}} areas rated High or Extreme, {{hit}} had a fire{{share}}; {{missed}} areas with a fire were rated lower.', {
    date, all: o.areas_with_fire, n: o.areas_rated_high_or_extreme, hit: o.of_those_with_fire, share: share === null ? '' : ` (${inWords(o.of_those_with_fire / o.areas_rated_high_or_extreme)})`, missed });
}

/** One line for an area on an archived day. */
export function fireSeenWords(a: Area, t: T): string | null {
  if (a.fire_detected === undefined) return null;
  return a.fire_detected ? t('forecast.fire_seen', 'A fire was detected in this area that day.') : t('forecast.fire_not_seen', 'No fire was detected in this area that day.');
}

const blockOf = (lat: number, lon: number): number => Math.floor(lat / 0.5) * 1000 + Math.floor(lon / 0.5);

/** Marks for the forest squares where a fire was actually detected on an archived day. `areas` limits them to some areas (a state filter); with no cells in the file, one mark per area with a fire. */
export function fireMarks(f: Pick<Forecast, 'areas' | 'fire_cells'>, areas: Area[] = f.areas, minForest = 0): MapPoint[] {
  if (f.fire_cells?.length) {
    const ids = new Set(areas.map(a => a.id));
    return f.fire_cells.filter(([la, lo, fo]) => ids.has(blockOf(la, lo)) && (fo ?? 1) >= minForest).map(([lat, lon], i) => ({ id: `seen-${i}`, lat, lon, symbol: 'signal_likely' as const }));
  }
  return areas.filter(a => a.fire_detected).map(a => ({ id: `seen-${a.id}`, lat: a.lat, lon: a.lon, symbol: 'signal_likely' as const }));
}

export type Typical = { active_days: number; min_fire_areas: number; high_or_extreme_had_fire: number; fire_rated_high_or_extreme: number };

/** One forest cell of the model's grid (about 11 km), as the risk replay serves it. */
export type DayCell = { lat: number; lon: number; forest: number | null; state?: string };

/** Forest land per cell: the cell square clipped to the forest boundaries. Key "lat,lon" with one decimal. */
export type ForestShapes = Record<string, Array<Array<[number, number]>>>;
/** A demo scene: one state on one archived day, small enough to read on a map. */
export type Scene = { id: string; date: string; state: string; label: string; rated: number; fire: number; hit: number; missed: number; false_alarms: number };

/** What the forecast got right and wrong in the areas shown (one state, or all). Needs an archived day (areas carry fire_detected). */
export function sceneWords(areas: Area[], label: string, t: T): string | null {
  const rated = areas.filter(a => a.level === 'high' || a.level === 'extreme'); const fire = areas.filter(a => a.fire_detected);
  if (!areas.length || areas[0].fire_detected === undefined) return null;
  const hit = rated.filter(a => a.fire_detected).length;
  return t('forecast.scene', '{{label}}: {{rated}} areas were rated High or Extreme and {{hit}} of them had a fire; {{missed}} of the {{fire}} areas with a fire were rated lower (missed), and {{fa}} rated High or Extreme had no fire (false alarms).', {
    label, rated: rated.length, hit, fire: fire.length, missed: fire.length - hit, fa: rated.length - hit });
}

export function areaBounds(areas: Area[]): Array<{ lat: number; lon: number }> {
  return areas.flatMap(a => [{ lat: a.bbox[1], lon: a.bbox[0] }, { lat: a.bbox[3], lon: a.bbox[2] }]);
}

/** "near Kendu" is shown as "Kendu" in lists and titles (concept A). */
export const areaTitle = (a: Pick<Area, 'name'>): string => a.name.replace(/^near /, '');

/** Highest level first, then the more likely area first. */
export const byLevel = (a: Area, b: Area): number => levelRank(b.level) - levelRank(a.level) || b.chance - a.chance;

/** How many areas are at each level. */
export function levelCounts(areas: readonly Pick<Area, 'level'>[]): Record<LevelId, number> {
  const c: Record<LevelId, number> = { none: 0, moderate: 0, high: 0, extreme: 0 };
  for (const a of areas) c[a.level]++;
  return c;
}

/** Expected new fires and the usual for the week, summed over the areas. `usual` is null when no area has one. */
export function expectedTotals(areas: readonly Area[]): { expected: number; usual: number | null } {
  const known = areas.filter(a => a.usual_fires !== null);
  return { expected: areas.reduce((s, a) => s + a.expected_fires, 0), usual: known.length ? known.reduce((s, a) => s + (a.usual_fires as number), 0) : null };
}

/** Clock time in India, "17:30", for an ISO instant. */
export const hhmm = (iso: string): string => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
/** "Tuesday, 18 February" for a YYYY-MM-DD calendar day. */
export const longDate = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
/** "18 Feb 2025" and "18 February 2025". */
export const dayMonthYear = (date: string, long = false): string => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: long ? 'long' : 'short', year: 'numeric', timeZone: 'UTC' });
/** "18 Feb" (phone day switch). */
export const dayMonth = (date: string): string => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** What to do: the table's lines the area's chance reaches, highest first. */
export const actionLines = (a: Area, actions: readonly Action[]): string[] => actionsFor(a, [...actions]).filter(x => x.on).map(x => x.text).reverse();

/** One entry of the Past examples menu: a whole archived day, or a state scene of one. */
export type ExampleItem = { key: string; date: string; state: string; sub: string };
/** Scenes first (a state on a day, with its label), then every other archived day as "All covered states". */
export function exampleItems(dates: readonly string[], scenes: readonly Scene[]): ExampleItem[] {
  const withScene = new Set(scenes.map(s => s.date));
  return [
    ...scenes.map(s => ({ key: s.id, date: s.date, state: s.state, sub: s.label })),
    ...dates.filter(d => !withScene.has(d)).map(d => ({ key: d, date: d, state: '', sub: 'All covered states' })),
  ];
}

/** The letter and number of an 11 km square on the area's 5 x 5 grid of the 2D sheet (A to E from the west, 1 to 5 from the north; concept A `gridRefFor`). */
export function gridRefFor(area: Pick<Area, 'bbox'>, look: { lat: number; lon: number }): string {
  const [w, , , n] = cellBox(area.bbox);
  const col = Math.min(4, Math.max(0, Math.floor((look.lon - w) / 0.1 + 1e-9))), row = Math.min(4, Math.max(0, Math.floor((n - look.lat) / 0.1 + 1e-9)));
  return `${'ABCDE'[col]}${row + 1}`;
}
