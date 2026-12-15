/** The map's event feed: outside alerts, the order of the list, the satellite picture of a day and the distance to a place. Pure, tested in unit/eventFeed.unit.ts. (Label declutter is in map/declutter.ts.) */
export type NewsItem = { id: string; type: 'fire' | 'drought' | 'flood' | 'cyclone'; title: string; level: 'Green' | 'Orange' | 'Red'; started: string; updated: string; lat: number; lon: number; url: string };
export const NEWS_TYPE: Record<NewsItem['type'], string> = { fire: 'Forest fire', drought: 'Drought', flood: 'Flood', cyclone: 'Cyclone' };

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

/** Straight-line distance and compass direction from where the person stands to the event. */
export function fromMe(me: { lat: number; lon: number }, to: { lat: number; lon: number }): { km: number; dir: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' } {
  const x = (to.lon - me.lon) * 111.32 * Math.cos(((me.lat + to.lat) / 2) * Math.PI / 180), y = (to.lat - me.lat) * 111.32;
  const d = Math.hypot(x, y), bearing = (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
  return { km: d < 10 ? Math.round(d * 10) / 10 : Math.round(d), dir: (['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const)[Math.round(bearing / 45) % 8] };
}

export const openLinks = (lat: number, lon: number) => [
  { name: 'Copernicus Browser', url: `https://browser.dataspace.copernicus.eu/?zoom=12&lat=${lat.toFixed(4)}&lng=${lon.toFixed(4)}` },
  { name: 'Planetary Computer', url: `https://planetarycomputer.microsoft.com/explore?c=${lon.toFixed(4)}%2C${lat.toFixed(4)}&z=11` },
];
