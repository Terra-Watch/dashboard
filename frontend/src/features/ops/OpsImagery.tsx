import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Pause, Play, Search, Satellite } from 'lucide-react';
import { ApiError, api } from '../../app/http';
import type { MapInstance } from '../map/WindLayer';
import type { MapTileOverlay } from '../map/MapView';
import { formatWhen } from '../citizen/format';

type Scene = {
  id: string;
  provider: string | null;
  constellation: string | null;
  product_type: string | null;
  resolution: string | null;
  gsd_meters: number | null;
  captured_at: string;
  cloud_coverage_percent: number | null;
  open_data: boolean;
  tiles_url: string;
  thumbnail_url: string | null;
};
type SceneSearch = { west: number; south: number; east: number; north: number; days: number };
type SceneResponse = { scenes: Scene[]; count: number; more_available: boolean; searched_at: string; days: number; source: string };

export function useOpsImagery(map: MapInstance | null) {
  const [terrain3D, setTerrain3D] = useState(false);
  const [search, setSearch] = useState<SceneSearch | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [tileFailed, setTileFailed] = useState(false);
  const query = useQuery({
    queryKey: ['ops-imagery-archives', search],
    enabled: search !== null,
    retry: false,
    staleTime: 5 * 60 * 1000,
    queryFn: () => {
      const params = new URLSearchParams({ west: String(search!.west), south: String(search!.south), east: String(search!.east), north: String(search!.north), days: String(search!.days) });
      return api<SceneResponse>(`/api/ops/imagery/archives?${params}`);
    },
  });
  const scenes = useMemo(() => [...(query.data?.scenes ?? [])].reverse(), [query.data]);
  const selected = scenes.find(scene => scene.id === selectedId) ?? scenes[scenes.length - 1] ?? null;
  useEffect(() => {
    if (!query.data) return;
    setSelectedId(query.data.scenes[0]?.id ?? null);
    setPlaying(false);
  }, [query.data]);
  useEffect(() => {
    if (!playing || scenes.length < 2) return;
    const timer = window.setInterval(() => {
      const index = scenes.findIndex(scene => scene.id === selected?.id);
      setSelectedId(scenes[(index + 1) % scenes.length].id);
    }, 1400);
    return () => window.clearInterval(timer);
  }, [playing, scenes, selected?.id]);
  const tileOverlay = useMemo<MapTileOverlay | null>(() => selected ? {
    url: selected.tiles_url,
    attribution: `${selected.constellation ?? 'Satellite imagery'} via SkyFi · open data`,
  } : null, [selected]);
  useEffect(() => setTileFailed(false), [tileOverlay?.url]);
  const searchArea = (days: number) => {
    if (!map) return;
    const b = map.getBounds();
    setPlaying(false);
    setSelectedId(null);
    setSearch({ west: Number(b.getWest().toFixed(4)), south: Number(b.getSouth().toFixed(4)), east: Number(b.getEast().toFixed(4)), north: Number(b.getNorth().toFixed(4)), days });
  };
  return { terrain3D, setTerrain3D, tileOverlay, tileFailed, setTileFailed, query, search, scenes, selected, selectedId, setSelectedId, playing, setPlaying, searchArea };
}

export type OpsImageryState = ReturnType<typeof useOpsImagery>;

export function OpsImageryControls({ map, imagery }: { map: MapInstance | null; imagery: OpsImageryState }) {
  const { t } = useTranslation();
  const { scenes, selected, setSelectedId, search, query, playing, setPlaying, tileFailed } = imagery;
  const selectedIndex = scenes.findIndex(scene => scene.id === selected?.id);
  const error = query.error instanceof ApiError ? query.error.detail : t('ops.imagery.error', 'Imagery search is unavailable right now.');
  return <section aria-label={t('ops.imagery.title', 'Satellite imagery')} className="space-y-3 rounded-panel border border-line bg-surface p-3 sm:p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-rq bg-action-tint text-action"><Satellite aria-hidden="true" size={18} /></span>
        <div><h2 className="font-bold">{t('ops.imagery.title', 'Satellite imagery')}</h2><p className="text-xs text-ink-muted">{t('ops.imagery.subtitle', 'Open-data Sentinel-2 scenes for the current map view. Search only; no imagery orders are placed.')}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 items-center gap-2 text-sm"><span>{t('ops.imagery.period', 'Past')}</span><select aria-label={t('ops.imagery.period', 'Search period')} value={search?.days ?? 30} onChange={event => imagery.searchArea(Number(event.target.value))} disabled={!map || query.isFetching} className="min-h-10 rounded-rq border border-control bg-surface px-2">{[7, 30, 90].map(days => <option key={days} value={days}>{days} {t('ops.imagery.days', 'days')}</option>)}</select></label>
        <button type="button" onClick={() => imagery.searchArea(search?.days ?? 30)} disabled={!map || query.isFetching} className="inline-flex min-h-10 items-center gap-2 rounded-rq bg-action px-3 text-sm font-bold text-on-action disabled:opacity-50"><Search aria-hidden="true" size={16} />{query.isFetching ? t('ops.imagery.searching', 'Searching…') : t('ops.imagery.search', 'Search this map area')}</button>
        <button type="button" aria-pressed={imagery.terrain3D} onClick={() => imagery.setTerrain3D(value => !value)} className={`min-h-10 rounded-rq border px-3 text-sm font-semibold ${imagery.terrain3D ? 'border-action bg-action-tint text-action' : 'border-control hover:bg-surface-2'}`}>{imagery.terrain3D ? t('ops.imagery.terrain_off', '2D map') : t('ops.imagery.terrain_on', '3D terrain')}</button>
      </div>
    </div>

    <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3" role="group" aria-label={t('ops.imagery.rendering', 'Imagery rendering')}>
      <span className="rounded-full border border-action/50 bg-action-tint px-3 py-1.5 text-sm font-semibold text-action">{t('ops.imagery.true_color', 'True color')}</span>
      <button type="button" disabled title={t('ops.imagery.swir_unavailable', 'The current SkyFi archive tile endpoint does not expose a verified SWIR band combination.') } className="min-h-9 cursor-not-allowed rounded-full border border-control px-3 text-sm text-ink-muted opacity-60">{t('ops.imagery.swir', 'SWIR')} · {t('ops.imagery.unavailable', 'unavailable')}</button>
      <span className="text-xs text-ink-muted">{t('ops.imagery.bands_note', 'SWIR needs a verified multispectral band-rendering endpoint; no false-color substitute is shown.')}</span>
    </div>

    {!search && <p className="border-t border-line pt-3 text-sm text-ink-muted">{t('ops.imagery.initial', 'Search the current map view to find available dated scenes.')}</p>}
    {query.isFetching && <p role="status" className="border-t border-line pt-3 text-sm text-ink-muted">{t('ops.imagery.loading', 'Searching open-data scenes…')}</p>}
    {query.isError && <p role="alert" className="border-t border-warn/40 pt-3 text-sm text-warn">{error}</p>}
    {tileFailed && <p role="alert" className="border-t border-warn/40 pt-3 text-sm text-warn">{t('ops.imagery.tiles_error', 'This scene was found, but its map tiles could not be loaded.')}</p>}
    {query.data && !query.isFetching && scenes.length === 0 && <p role="status" className="border-t border-line pt-3 text-sm text-ink-muted">{t('ops.imagery.empty', 'No open-data scenes found for this map area and period. Try a wider time range or zoom out slightly.')}</p>}
    {query.data?.more_available && <p role="status" className="border-t border-line pt-3 text-xs text-ink-muted">{t('ops.imagery.truncated', 'Showing the latest 100 scenes. Choose a shorter period to narrow the results.')}</p>}
    {scenes.length > 0 && selected && <div className="space-y-3 border-t border-line pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">{selected.thumbnail_url && <img src={selected.thumbnail_url} alt="" className="size-12 shrink-0 rounded-rq border border-line object-cover" loading="lazy" />}<div className="min-w-0"><p className="font-semibold">{formatWhen(selected.captured_at)} · {selected.constellation ?? selected.provider ?? 'Satellite scene'}</p><p className="text-xs text-ink-muted">{selected.provider ?? 'SkyFi'} · {selected.product_type ?? 'multispectral'} · {selected.resolution ?? 'provider resolution'}{selected.gsd_meters != null ? ` · ${selected.gsd_meters} m GSD` : ''} · {selected.cloud_coverage_percent == null ? t('ops.imagery.cloud_unknown', 'cloud cover unavailable') : t('ops.imagery.cloud', '{{percent}}% cloud cover', { percent: selected.cloud_coverage_percent.toFixed(1) })} · {t('ops.imagery.open_data', 'Open data')}</p></div></div>
        <button type="button" onClick={() => setPlaying(value => !value)} disabled={scenes.length < 2} className="inline-flex min-h-10 items-center gap-2 rounded-rq border border-control px-3 text-sm font-semibold disabled:opacity-50">{playing ? <Pause aria-hidden="true" size={16} /> : <Play aria-hidden="true" size={16} />}{playing ? t('ops.imagery.pause', 'Pause') : t('ops.imagery.play', 'Play scenes')}</button>
      </div>
      <div className="flex items-center gap-3">
        <input aria-label={t('ops.imagery.timeline', 'Scene timeline')} type="range" min={0} max={Math.max(0, scenes.length - 1)} value={Math.max(0, selectedIndex)} onChange={event => { setPlaying(false); setSelectedId(scenes[Number(event.target.value)].id); }} className="min-w-0 flex-1 accent-action" />
        <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">{selectedIndex + 1}/{scenes.length}</span>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-ink-muted"><span>{scenes[0] ? new Date(scenes[0].captured_at).toLocaleDateString() : ''}</span><span>{scenes.length ? new Date(scenes[scenes.length - 1].captured_at).toLocaleDateString() : ''}</span><span className="sr-only">{t('ops.imagery.map_area_note', 'Search covers the map view at the time you pressed Search.')}</span></div>
    </div>}
  </section>;
}
