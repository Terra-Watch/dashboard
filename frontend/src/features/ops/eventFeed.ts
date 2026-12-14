/** The map's event feed: outside alerts, which title chips fit, the order of the list, and the satellite picture of a day. Pure, tested in unit/eventFeed.unit.ts. */
export type NewsItem = { id: string; type: 'fire' | 'drought' | 'flood' | 'cyclone'; title: string; level: 'Green' | 'Orange' | 'Red'; started: string; updated: string; lat: number; lon: number; url: string };
export const NEWS_TYPE: Record<NewsItem['type'], string> = { fire: 'Forest fire', drought: 'Drought', flood: 'Flood', cyclone: 'Cyclone' };

export type Chip = { id: string; x: number; y: number; width: number; priority: number };
const CHIP_H = 32, GAP = 10;
/** How many chips a view may hold: few across the country, more the closer you look. */
export const chipBudget = (zoom: number) => zoom < 5.5 ? 3 : zoom < 6.5 ? 6 : zoom < 8 ? 12 : 40;

/** Which chips to draw: highest priority first, and a chip that would cover one already placed is left out (its dot stays on the map). */
export function placeChips(chips: readonly Chip[], limit = Infinity): Set<string> {
  const placed: Chip[] = [];
  for (const chip of [...chips].sort((a, b) => b.priority - a.priority)) {
    if (placed.length >= limit) break;
    const clash = placed.some(other => Math.abs(other.x - chip.x) < (other.width + chip.width) / 2 && Math.abs(other.y - chip.y) < CHIP_H);
    if (!clash) placed.push(chip);
  }
  return new Set(placed.map(chip => chip.id));
}
export const chipWidth = (title: string, status: string) => Math.min(224, 48 + 6.5 * title.length + 6 * status.length);
export const CHIP_LIFT = CHIP_H / 2 + GAP;

export type FeedOrder = 'recent' | 'severity';
export function sortFeed<T extends { time?: string; severity: number }>(rows: readonly T[], order: FeedOrder): T[] {
  const at = (row: T) => Date.parse(row.time ?? '') || 0;
  return [...rows].sort((a, b) => (order === 'severity' && b.severity - a.severity) || at(b) - at(a));
}

/** A 30 m Sentinel-2 picture (NASA GIBS, harmonised Landsat/Sentinel) of about 20 km by 14 km around the point on one day. */
export function sceneImage(lat: number, lon: number, date: string): string {
  const box = [lat - 0.065, lon - 0.1, lat + 0.065, lon + 0.1].map(v => v.toFixed(4)).join(',');
  return `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=HLS_S30_Nadir_BRDF_Adjusted_Reflectance&CRS=EPSG:4326&BBOX=${box}&WIDTH=640&HEIGHT=416&FORMAT=image/jpeg&TIME=${date}`;
}

export const openLinks = (lat: number, lon: number) => [
  { name: 'Copernicus Browser', url: `https://browser.dataspace.copernicus.eu/?zoom=12&lat=${lat.toFixed(4)}&lng=${lon.toFixed(4)}` },
  { name: 'Planetary Computer', url: `https://planetarycomputer.microsoft.com/explore?c=${lon.toFixed(4)}%2C${lat.toFixed(4)}&z=11` },
];
