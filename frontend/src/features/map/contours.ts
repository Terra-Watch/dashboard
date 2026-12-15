// Contour lines for the 2D sheet, made in the browser from the shipped elevation tiles with maplibre-contour (owner-approved package).
// Loaded lazily: the map asks the `tw-contour` protocol for a tile, and only then does this file load. Region: 100 m, index every 500 m. Local (z11+): 20 m, index every 100 m.
import contour from 'maplibre-contour';
import { demTile } from './elevation.ts';

const THRESHOLDS: Record<'region' | 'local', { [zoom: number]: number[] }> = { region: { 0: [100, 500] }, local: { 0: [20, 100] } };
type Params = { url: string };
type Source = InstanceType<typeof contour.DemSource>;
let source: Source | null = null;

function demSource(): Source {
  if (source) return source;
  // the DEM comes from our own PMTiles archives, so the manager's fetch is replaced; a missing tile answers 404 so a lower zoom stands in
  source = new contour.DemSource({ url: 'tw-dem://{z}/{x}/{y}', encoding: 'terrarium', maxzoom: 12, minzoom: 5, sparse: true, worker: false });
  (source.manager as unknown as { getTile: (url: string) => Promise<{ data: Blob }> }).getTile = async url => {
    const [z, x, y] = (url.match(/(\d+)\/(\d+)\/(\d+)$/) ?? []).slice(1).map(Number);
    const blob = await demTile(z, x, y);
    if (!blob) throw Object.assign(new Error('no tile'), { status: 404 });
    return { data: blob };
  };
  return source;
}

/** The handler for `tw-contour://region|local/{z}/{x}/{y}`. */
export async function contourTile(params: Params, abort: AbortController): Promise<{ data: ArrayBuffer }> {
  const m = params.url.match(/^tw-contour:\/\/(region|local)\/(\d+)\/(\d+)\/(\d+)/);
  if (!m) throw new Error('bad contour tile url');
  const s = demSource();
  const url = s.contourProtocolUrl({ thresholds: THRESHOLDS[m[1] as 'region' | 'local'], elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours' }).replace('{z}', m[2]).replace('{x}', m[3]).replace('{y}', m[4]);
  return s.contourProtocolV4({ url }, abort);
}
