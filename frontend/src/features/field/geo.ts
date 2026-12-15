const R = 6371.0088;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line distance in km between two points (not travel time). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing in degrees (0 = north, clockwise) from a to b. */
export function bearingDeg(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

const POINTS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const WORDS8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const idx8 = (degrees: number): number => Math.round((((degrees % 360) + 360) % 360) / 45) % 8;
/** Eight-point compass letters for rows ("NE"); concept A twmap.js `point8`. */
export const point8 = (degrees: number): string => POINTS8[idx8(degrees)];
/** The same point in words for titles ("north-east"); twmap.js `pointWords`. */
export const pointWords = (degrees: number): string => WORDS8[idx8(degrees)];

/** Distance for a row or a card: under 1 km whole metres, under 10 km one decimal, else whole km (concept A fmtKm L828). */
export function fmtKm(km: number): string { return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`; }

/** Total climb and descent along a sampled section; a rise or fall counts only after it passes `hysteresis` metres, so ground noise adds nothing (twmap.js `climb`). Points without a height are skipped. */
export function climb(points: ReadonlyArray<{ e: number | null }>, hysteresis = 10): { up: number; down: number } {
  let up = 0, down = 0, ref = points[0]?.e ?? 0;
  for (const p of points) {
    const e = p.e ?? ref, d = e - ref;
    if (d >= hysteresis) { up += d; ref = e; } else if (d <= -hysteresis) { down -= d; ref = e; }
  }
  return { up: Math.round(up), down: Math.round(down) };
}

/** Inside an 11 km square, a person is "in it" when the straight-line distance to its middle is under 5.5 km (concept A L829). */
export const IN_SQUARE_KM = 5.5;
export const youAreInIt = (km: number): boolean => km < IN_SQUARE_KM;

/** The point `km` away from `from` along a compass bearing (spherical earth, as distanceKm). Used to put the camera between a person and what they look at. */
export function destination(from: { lat: number; lon: number }, deg: number, km: number): { lat: number; lon: number } {
  const d = km / R, b = rad(deg), lat1 = rad(from.lat), lon1 = rad(from.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: (lat2 * 180) / Math.PI, lon: ((((lon2 * 180) / Math.PI) + 540) % 360) - 180 };
}
