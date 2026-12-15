import { levelRank, type Area } from '../forecast/model.ts';
import { bearingDeg, point8, distanceKm, fmtKm, youAreInIt } from './geo.ts';

/** One thing to go and look at near the officer. A satellite signal is "heat, not confirmed"; a station is a prompt for a person; a place to look comes from the forecast. */
export type AroundKind = 'task' | 'fire' | 'look' | 'station';
export type AroundItem = {
  key: string; kind: AroundKind; title: string; sub?: string; lat: number; lon: number; to: string;
  /** The name in a list row when it is shorter than the title ("Chhuipani" for "Square by Chhuipani"). */
  short?: string;
};
export type Near = AroundItem & { km: number | null; deg: number | null };
type Me = { lat: number; lon: number } | null;

/** Adds straight-line distance and bearing from the officer, and orders nearest first. With no position the order is kept (nothing is guessed). */
export function nearestFirst(items: readonly AroundItem[], me: Me, limit = Infinity): Near[] {
  const rows = items.map(item => me ? { ...item, km: distanceKm(me, item), deg: bearingDeg(me, item) } : { ...item, km: null, deg: null });
  if (me) rows.sort((a, b) => a.km! - b.km!);
  return rows.slice(0, limit);
}

/** "2.0 km W 249°": distance, compass point and degrees. */
export const bearingText = (row: Pick<Near, 'km' | 'deg'>): string => row.km === null || row.deg === null ? '' : `${fmtKm(row.km)} ${point8(row.deg)} ${Math.round(row.deg)}°`;

/** A place to look is "in it" when the person stands under 5.5 km from its middle (the square is 11 km across). Only places to look say this. */
export const isInIt = (row: Pick<Near, 'kind' | 'km'>): boolean => row.kind === 'look' && row.km !== null && youAreInIt(row.km);

/** The order the first thing is chosen in when no task waits: an accepted task, then satellite heat, then places to look, then stations to check (concept A L1071-1075). */
const ORDER: readonly AroundKind[] = ['task', 'fire', 'look', 'station'];

/** The one to show first without a tap: a task waiting for an answer, else the nearest of the first kind there is, else nothing. */
export function mostUrgent(waiting: readonly AroundItem[], others: readonly AroundItem[], me: Me): Near | null {
  const first = nearestFirst(waiting, me, 1)[0];
  if (first) return first;
  for (const kind of ORDER) { const hit = nearestFirst(others.filter(item => item.kind === kind), me, 1)[0]; if (hit) return hit; }
  return null;
}

/** Places to look from a day's forecast: the squares of the areas rated High or above, the highest areas first (`maxAreas`), `perArea` squares from each. Never names a spot inside the square. */
export function lookItems(areas: readonly Area[], maxAreas = 6, perArea = 3): AroundItem[] {
  const rated = areas.filter(a => levelRank(a.level) >= levelRank('high')).sort((a, b) => levelRank(b.level) - levelRank(a.level) || b.chance - a.chance).slice(0, maxAreas);
  return rated.flatMap(a => (a.look ?? []).slice(0, perArea).map(l => ({
    key: `look-${a.id}-${l.cell_id}`, kind: 'look' as const, lat: l.lat, lon: l.lon, to: '/field/tasks',
    title: l.place ? `Square by ${l.place.name}` : 'Forest square', short: l.place ? l.place.name : 'Forest square', sub: l.inside ? `${l.inside.name}, ${l.inside.kind.toLowerCase()}` : undefined,
  })));
}
