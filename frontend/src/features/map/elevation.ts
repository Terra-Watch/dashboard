// Ground height from the elevation tiles shipped with the site (public/tiles/dem.pmtiles z5-10, dem-fires.pmtiles z11-12; lossless WebP, Terrarium encoding).
// Bilinear inside a tile with the edge clamped, as concept A twmap.js L50-61. The pure helpers have unit tests; the tile reading needs a browser.
import { PMTiles } from 'pmtiles';

const SIZE = 256;

/** Terrarium: metres = R*256 + G + B/256 - 32768. */
export function decodeTerrarium(rgba: ArrayLike<number>, n: number = SIZE): Float32Array {
  const out = new Float32Array(n * n);
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768;
  return out;
}

/** Tile column and row as fractions (the integer part is the tile). */
export function tileXY(lon: number, lat: number, z: number): { fx: number; fy: number } {
  const n = 2 ** z;
  return { fx: ((lon + 180) / 360) * n, fy: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n };
}

/** Height at a position inside one tile, `u` and `v` in 0..1 across it. Samples sit at pixel centres; outside the first and last centre the value clamps. */
export function bilinear(grid: ArrayLike<number>, u: number, v: number, n: number = SIZE): number {
  const sx = Math.min(n - 1.001, Math.max(0, u * n - 0.5)), sy = Math.min(n - 1.001, Math.max(0, v * n - 0.5));
  const x0 = Math.floor(sx), y0 = Math.floor(sy), tx = sx - x0, ty = sy - y0, at = (x: number, y: number) => grid[y * n + x];
  return at(x0, y0) * (1 - tx) * (1 - ty) + at(x0 + 1, y0) * tx * (1 - ty) + at(x0, y0 + 1) * (1 - tx) * ty + at(x0 + 1, y0 + 1) * tx * ty;
}

/* ---- tile reading (browser) ---- */
const ARCHIVES = { main: '/tiles/dem.pmtiles', fires: '/tiles/dem-fires.pmtiles' } as const;
const archives: Partial<Record<keyof typeof ARCHIVES, PMTiles>> = {};
const archive = (k: keyof typeof ARCHIVES) => (archives[k] ??= new PMTiles(`${window.location.origin}${ARCHIVES[k]}`));

/** One tile of the DEM as an image blob, or null when the archives do not hold it (z11-12 exist only around the shipped fires). */
export async function demTile(z: number, x: number, y: number): Promise<Blob | null> {
  try {
    const hit = await archive(z >= 11 ? 'fires' : 'main').getZxy(z, x, y);
    return hit ? new Blob([hit.data], { type: 'image/webp' }) : null;
  } catch { return null; }
}

const decoded = new Map<string, Float32Array>();
async function grid(z: number, x: number, y: number): Promise<Float32Array | null> {
  const key = `${z}/${x}/${y}`;
  const kept = decoded.get(key);
  if (kept) return kept;
  const blob = await demTile(z, x, y);
  if (!blob) return null;
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = new OffscreenCanvas(SIZE, SIZE), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bitmap, 0, 0); bitmap.close();
  const values = decodeTerrarium(g.getImageData(0, 0, SIZE, SIZE).data);
  if (decoded.size > 64) decoded.delete(decoded.keys().next().value!);   // shortcut: oldest-first eviction, not LRU; fine for a section of a few hundred samples
  decoded.set(key, values);
  return values;
}

/** Metres above sea level at a point, from the deepest zoom the archives hold; null outside the shipped states. */
export async function elevationAt(lon: number, lat: number, maxZoom = 12): Promise<number | null> {
  for (let z = maxZoom; z >= 5; z--) {
    const { fx, fy } = tileXY(lon, lat, z), tx = Math.floor(fx), ty = Math.floor(fy);
    const values = await grid(z, tx, ty);
    if (values) return bilinear(values, fx - tx, fy - ty);
  }
  return null;
}
