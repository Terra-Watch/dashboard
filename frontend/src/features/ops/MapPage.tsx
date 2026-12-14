import { useQuery } from '@tanstack/react-query';
import { useMemo, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { AlertTriangle, ArrowLeft, Flame, List, LocateFixed, Map as MapIcon, Newspaper, Radio, Satellite } from 'lucide-react';
import { api } from '../../app/http';
import { Notice } from '../../ui/Notice';
import { RungBadge } from '../../ui/RungBadge';
import { ageText, rungOfStatus } from '../../ui/ladder';
import { formatWhen } from '../citizen/format';
import { WindLayer, type MapInstance } from '../map/WindLayer';
import type { WindGrid } from '../map/windField';
import { IncidentPreview } from '../incidents/IncidentPreview';
import { Legend } from '../map/Legend';
import { MapView } from '../map/MapView';
import { SYMBOL_OF_RUNG, boundsOf, type MapPoint, type MapPolygon } from '../map/geojson';
import { TIME_WINDOWS, canShow, minutesSinceMidnight, withinHours, type LayerId, type TimeWindow } from '../map/profiles';
import { communityBox, useCommunities } from '../../lib/community';
import { useIncidents, useOpsRegion, type Incident } from './useOps';
import { basemapStyle, satelliteStyle } from '../map/style';
import { useStations } from '../stations/api';
import { statementWords, symbolOf } from '../stations/model';
import { useDates, useForecast } from '../forecast/api';
import { fireMarks } from '../forecast/model';
import { OpsImageryControls, useOpsImagery } from './OpsImagery';
import { useBoard } from '../fires/api';
import { fireName } from '../fires/model';
import { CHIP_LIFT, NEWS_TYPE, chipBudget, chipWidth, placeChips, sortFeed, type FeedOrder, type NewsItem } from './eventFeed';
import { FireDetailCard, NewsDetailCard } from './EventDetail';

type Hotspot = { id: number; satellite: string; acq_datetime: string; latitude: number; longitude: number; frp: number | null; age_minutes: number };
type Freshness = { source: string; fetched_at: string; age_seconds: number; stale: boolean | null };
type Wind = { wind_speed_ms: number; wind_dir_deg: number; valid_time: string; freshness: Freshness; temperature_c?: number; humidity_pct?: number };
type NoticeArea = { id: number; title: string; severity: string; area_geojson: { type: string; coordinates: number[][][] } | null };
type EventRecord = { id: string; title: string; meta: string; status: string; kind: 'incident' | 'signal' | 'station' | 'archive' | 'fire' | 'news'; severity: number; time?: string; age?: string; tone: 'danger' | 'warn' | 'ok' | 'unconfirmed' | 'muted'; lat?: number; lon?: number };

const PRESETS: Array<{ id: string; label: string; layers: LayerId[] }> = [
  { id: 'situation', label: 'Situation', layers: ['incidents', 'reports', 'signals', 'advisories'] },
  { id: 'field', label: 'Field', layers: ['incidents', 'advisories'] },
];

function Chip({ label, freshness, status = 'ok' }: { label: string; freshness?: Freshness; status?: 'ok' | 'off' | 'loading' | 'error' }) {
  const { t } = useTranslation();
  const hasAge = status === 'ok' && freshness != null && typeof freshness.age_seconds === 'number';
  const age = hasAge ? Math.max(0, Math.round(freshness!.age_seconds / 60)) : null;
  const stale = status === 'ok' && freshness?.stale === true;
  // say what is true: a layer that is switched off is not "not connected", and a feed with no rows yet is not "0 min" old
  const state = status === 'off' ? t('map.layer_off', 'layer off') : status === 'loading' ? t('map.chip_loading', 'loading') : status === 'error' ? t('map.not_available', 'not available')
    : age !== null ? (age < 60 ? `${age} min` : `${Math.round(age / 60)} h`) : t('map.no_data_yet', 'no data yet');
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-sm ${stale ? 'border-warn bg-warn-tint font-semibold' : 'border-line text-ink-muted'}`}>{label} · {state}{stale ? ` · ${t('map.stale', 'stale')}` : ''}</span>;
}

const PIN: Partial<Record<EventRecord['kind'], { priority: number; dot: string }>> = { incident: { priority: 300, dot: 'bg-orange-400 ring-orange-400/20' }, fire: { priority: 200, dot: 'bg-red-500 ring-red-500/25' }, news: { priority: 100, dot: 'bg-sky-400 ring-sky-400/20' } };

function EventPins({ map, records, selected, onSelect }: { map: MapInstance | null; records: EventRecord[]; selected: string | null; onSelect: (id: string) => void }) {
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  useEffect(() => {
    if (!map) return;
    const update = () => {
      const bounds = map.getContainer().getBoundingClientRect();
      const next: Record<string, { x: number; y: number }> = {};
      for (const record of records.filter(item => PIN[item.kind] && item.lat != null && item.lon != null)) {
        const p = map.project([record.lon!, record.lat!]);
        if (p.x >= 0 && p.y >= 0 && p.x <= bounds.width && p.y <= bounds.height) next[record.id] = { x: p.x, y: p.y };
      }
      setPositions(next);
    };
    update();
    map.on('move', update); map.on('moveend', update); map.on('resize', update);
    return () => { map.off('move', update); map.off('moveend', update); map.off('resize', update); };
  }, [map, records]);
  const onScreen = records.filter(item => positions[item.id]);
  const shown = placeChips(onScreen.map(r => ({ id: r.id, x: positions[r.id].x, y: positions[r.id].y, width: chipWidth(r.title, r.age ?? r.status), priority: (r.id === selected ? 1000 : PIN[r.kind]!.priority) + r.severity })), chipBudget(map?.getZoom() ?? 0));
  // inside the map's own container, so that scrolling or pinching over a chip zooms the map and not the page
  return map && createPortal(<div className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">{onScreen.filter(r => shown.has(r.id)).map(record => <button key={record.id} type="button" data-map-chip onClick={() => onSelect(record.id)} aria-pressed={selected === record.id} className={`pointer-events-auto absolute flex max-w-56 -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-full border px-2.5 py-1.5 text-left text-xs font-semibold text-white shadow-lg transition-colors ${selected === record.id ? 'border-amber-300 bg-[#171512]' : 'border-white/20 bg-[#171512]/95 hover:bg-black'}`} style={{ left: positions[record.id].x, top: positions[record.id].y - CHIP_LIFT }}><span className={`size-2.5 shrink-0 rounded-full ring-4 ${PIN[record.kind]!.dot}`}/><span className="truncate">{record.title}</span><span className="max-w-24 shrink-0 truncate text-[11px] font-medium text-amber-300">{record.age ?? record.status}</span></button>)}</div>, map.getCanvasContainer());
}

export function OpsMapPage() {
  const { t } = useTranslation();
  const region = useOpsRegion();
  const communities = useCommunities();
  const incidents = useIncidents();
  const [hours, setHours] = useState<TimeWindow>(0);
  const [preset, setPreset] = useState('situation');
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<'map' | 'list'>('map');
  const [mobileRailOpen, setMobileRailOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [showWind, setShowWind] = useState(false);
  const [showBearings, setShowBearings] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const stations = useStations();
  const [showNews, setShowNews] = useState(true);
  const [tab, setTab] = useState<'all' | 'fire' | 'news'>('all');
  const [order, setOrder] = useState<FeedOrder>('recent');
  const fires = useBoard(false);
  const news = useQuery({ queryKey: ['ops-news'], retry: false, staleTime: 15 * 60_000, refetchInterval: 15 * 60_000, enabled: showNews, queryFn: () => api<{ items: NewsItem[]; partial: boolean }>('/api/ops/events/news') });
  const [mapInstance, setMapInstance] = useState<MapInstance | null>(null);
  const imagery = useOpsImagery(mapInstance);
  // Demo: an archived day of 2025 with the fires the satellite actually detected that day, in place of live items.
  const [demo, setDemo] = useState(false); const [showFires, setShowFires] = useState(true); const [demoState, setDemoState] = useState(''); const [sceneId, setSceneId] = useState<string | null>(null); const [demoDate, setDemoDate] = useState<string | null>(null);
  const demoDates = useDates('archive');
  const scenes = demo ? demoDates.data?.scenes ?? [] : [];
  // the demo opens on the first scene: one state on one day, small enough to read
  useEffect(() => { if (demo && scenes.length && sceneId === null) { setSceneId(scenes[0].id); setDemoDate(scenes[0].date); setDemoState(scenes[0].state); } }, [demo, scenes, sceneId]);
  const demoDay = demo ? demoDate ?? (demoDates.data ? (demoDates.data.dates.includes('2025-03-10') ? '2025-03-10' : demoDates.data.latest) : null) : null;
  const demoForecast = useForecast(demoDay, 'archive');
  const layers = new Set(PRESETS.find(item => item.id === preset)!.layers.filter(layer => canShow('control_room', layer)));

  // Satellite basemap toggle
  const satelliteEnabled = import.meta.env.VITE_SATELLITE_BASEMAP === 'true';
  const satelliteTileUrl = import.meta.env.VITE_SATELLITE_TILE_URL as string | undefined;
  const satelliteAttribution = import.meta.env.VITE_SATELLITE_ATTRIBUTION as string | undefined;
  const hillshadeTileUrl = import.meta.env.VITE_HILLSHADE_TILE_URL as string | undefined;
  
  const [basemapType, setBasemapType] = useState<'map' | 'satellite'>(() => {
    if (!satelliteEnabled) return 'map';
    return satelliteTileUrl ? 'satellite' : 'map';
  });

  const [satelliteFailed, setSatelliteFailed] = useState(false);

  const currentBasemapStyle = useMemo(() => {
    if (basemapType === 'satellite' && satelliteTileUrl && satelliteAttribution) {
      return satelliteStyle(satelliteTileUrl, satelliteAttribution, undefined, undefined, hillshadeTileUrl);
    }
    // Return null for default basemap - MapView will use its own basemapStyle()
    return null;
  }, [basemapType, satelliteTileUrl, satelliteAttribution, hillshadeTileUrl]);

  useEffect(() => {
    if (!satelliteEnabled) return;
    try {
      localStorage.setItem('resq_basemap_pref', basemapType);
    } catch {
      // localStorage may be unavailable
    }
  }, [basemapType, satelliteEnabled]);

  useEffect(() => {
    if (basemapType === 'satellite' && !navigator.onLine) {
      setSatelliteFailed(true);
      setBasemapType('map');
      try {
        localStorage.removeItem('resq_basemap_pref');
      } catch {
        // localStorage may be unavailable
      }
    }
  }, [basemapType]);

  const chosen = (communities.data?.items ?? []).find(c => c.slug === region);
  const box = chosen ? communityBox(chosen) : [74, 15.6, 87.9, 26.9] as [number, number, number, number];
  const signals = useQuery({ queryKey: ['map-hotspots', box.join(), hours], retry: false, enabled: layers.has('signals'), refetchInterval: 5 * 60_000, queryFn: () => api<{ items: Hotspot[]; freshness: Freshness }>(`/api/hotspots?min_lon=${box[0]}&min_lat=${box[1]}&max_lon=${box[2]}&max_lat=${box[3]}&since_hours=${hours || Math.max(1, Math.ceil(minutesSinceMidnight() / 60))}`).then(r => hours ? r : { ...r, items: r.items.filter(i => i.age_minutes <= minutesSinceMidnight()) }) });
  const wind = useQuery({ queryKey: ['map-wind', region], retry: false, queryFn: () => api<Wind>(`/api/weather/context?lat=${(box[1] + box[3]) / 2}&lon=${(box[0] + box[2]) / 2}`) });
  // always the whole of India, not the current region: a grid that follows the region leaves most of the country without wind and draws a visible rectangle
  const windGrid = useQuery({
    queryKey: ['map-wind-grid', 'india'], retry: false, staleTime: 25 * 60 * 1000, refetchInterval: 30 * 60 * 1000, enabled: showWind,
    queryFn: () => api<WindGrid & { freshness: Freshness }>('/api/weather/wind-grid?min_lon=66&min_lat=5&max_lon=100&max_lat=38&n=12'),
  });

  const notices = useQuery({ queryKey: ['map-notices'], retry: false, enabled: layers.has('advisories'), queryFn: () => api<{ items: NoticeArea[] }>('/api/notices?status=published') });
  
  const shown = useMemo(() => (incidents.data ?? []).filter(item => (!region || item.community_slug === region) && item.latitude != null && item.longitude != null && (item.status === 'closed' ? false : withinHours(item.created_at, hours))), [incidents.data, region, hours]);
  const livePoints: MapPoint[] = useMemo(() => [
    ...shown.filter(item => item.status === 'reported' ? layers.has('reports') : layers.has('incidents')).map(item => ({ id: `i${item.id}`, lat: item.latitude!, lon: item.longitude!, symbol: SYMBOL_OF_RUNG[rungOfStatus(item.status)], label: `#${item.id}` })),
    ...(showStations ? (stations.data?.items ?? []).filter(x => (!region || true) && x.latitude != null).map(x => ({ id: `t${x.id}`, lat: x.latitude, lon: x.longitude, symbol: symbolOf(x), label: x.name })) : []),
    ...(layers.has('signals') ? (signals.data?.items ?? []).map(item => ({ id: `s${item.id}`, lat: item.latitude, lon: item.longitude, symbol: 'signal' as const, ageMinutes: item.age_minutes })) : []),
    // active fires follow the satellite layer; a chosen community keeps only the fires in its box. Alerts are India-wide.
    ...(layers.has('signals') ? (fires.data?.items ?? []).filter(f => !region || (f.lon >= box[0] && f.lon <= box[2] && f.lat >= box[1] && f.lat <= box[3])).map(f => ({ id: `f${f.id}`, lat: f.lat, lon: f.lon, symbol: f.kind === 'likely' ? 'signal_likely' as const : 'signal' as const })) : []),
    ...(showNews ? (news.data?.items ?? []).map(item => ({ id: `a${item.id}`, lat: item.lat, lon: item.lon, symbol: 'news' as const })) : []),
  ], [shown, signals.data, layers, showStations, stations.data, region, fires.data, news.data, showNews, box.join()]);
  type Bearings = { label: string; wedges: Array<{ incident_id: number; coords: Array<[number, number]> }>; areas: Array<{ incident_ids: number[]; count: number; area_km2: number; coords: Array<[number, number]> }> };
  const bearings = useQuery({ queryKey: ['report-bearings', 6], retry: false, staleTime: 30_000, refetchInterval: 60_000, enabled: showBearings, queryFn: () => api<Bearings>('/api/bearings?since_hours=6') });
  const bearingPolygons: MapPolygon[] = useMemo(() => showBearings && bearings.data ? [
    ...bearings.data.wedges.map(w => ({ id: `bw${w.incident_id}`, ring: w.coords, tone: 'envelope' as const })),
    ...bearings.data.areas.map((a, i) => ({ id: `ba${i}`, ring: a.coords, tone: 'warning' as const, label: t('map.bearing_area', { count: a.count, km: a.area_km2, defaultValue: '{{count}} reports point here (about {{km}} km²)' }) })),
  ] : [], [bearings.data, showBearings, t]);
  const livePolygons: MapPolygon[] = useMemo(() => [...bearingPolygons, ...(layers.has('advisories') ? (notices.data?.items ?? []) : []).filter(item => item.area_geojson?.coordinates?.[0]).map(item => ({ id: `n${item.id}`, ring: item.area_geojson!.coordinates[0] as Array<[number, number]>, tone: item.severity === 'warning' ? 'warning' as const : 'advisory' as const, label: item.title }))], [notices.data, layers, bearingPolygons]);
  const demoFire = demo ? demoForecast.data : undefined;
  const demoStates = useMemo(() => [...new Set((demoFire?.areas ?? []).map(x => x.state))].sort(), [demoFire]);
  const demoAreas = useMemo(() => (demoFire ? demoFire.areas.filter(a => !demoState || a.state === demoState) : []), [demoFire, demoState]);
  const points = useMemo<MapPoint[]>(() => (demo ? (demoFire && showFires ? fireMarks(demoFire, demoAreas, 0) : []) : livePoints), [demo, demoFire, showFires, demoAreas, livePoints]);
  // the forecast where the model scored: forest cells shaded by their area's level; the 55 km outlines are optional, and are the fallback when the cells are not available
  const polygons: MapPolygon[] = demo ? [] : livePolygons;
  const fitted = useMemo(() => points.filter(p => !p.id.startsWith('a')), [points]);
  const bounds = useMemo(() => boundsOf(fitted.length ? fitted.map(p => ({ lat: p.lat, lon: p.lon })) : demo ? [{ lat: 8, lon: 70 }, { lat: 35, lon: 97 }] : [{ lat: box[1], lon: box[0] }, { lat: box[3], lon: box[2] }]), [fitted, box, demo]);

  const selectedIncident: Incident | undefined = selected?.startsWith('i') ? incidents.data?.find(item => item.id === Number(selected.slice(1))) : undefined;
  const selectedStation = selected?.startsWith('t') ? stations.data?.items.find(item => item.id === Number(selected.slice(1))) : undefined;
  const selectedSignal = selected?.startsWith('s') ? signals.data?.items.find(item => item.id === Number(selected.slice(1))) : undefined;
  const selectedFire = selected?.startsWith('f') ? fires.data?.items.find(f => `f${f.id}` === selected) : undefined;
  const selectedNews = selected?.startsWith('a') ? news.data?.items.find(item => `a${item.id}` === selected) : undefined;
  const selectedArchiveFire = selected?.startsWith('seen-') ? points.find(point => point.id === selected) : undefined;
  const eventRecords = useMemo<EventRecord[]>(() => points.flatMap((point): EventRecord[] => {
    if (point.id.startsWith('i')) {
      const item = incidents.data?.find(row => row.id === Number(point.id.slice(1)));
      if (!item) return [];
      const rung = rungOfStatus(item.status);
      const tone = item.status === 'contained' ? 'ok' : item.status === 'responding' ? 'warn' : item.status === 'reported' ? 'unconfirmed' : 'danger';
      return [{ id: point.id, title: `#${item.id} · ${t(`rung.${rung}`)}`, meta: `${t(`ops.preview.source_${item.source}`, item.source)} · ${formatWhen(item.observed_at ?? item.created_at)} · ${item.latitude!.toFixed(3)}, ${item.longitude!.toFixed(3)}`, status: t(`rung.${rung}`), kind: 'incident' as const, severity: item.status === 'reported' ? 2 : item.status === 'contained' ? 1 : 3, time: item.observed_at ?? item.created_at, tone, lat: item.latitude!, lon: item.longitude! }];
    }
    if (point.id.startsWith('t')) {
      const item = stations.data?.items.find(row => row.id === Number(point.id.slice(1)));
      if (!item) return [];
      const tone = item.status === 'offline' || item.status === 'never' ? 'muted' : item.status === 'late' || item.status === 'online' && item.pm25_vs_normal !== null && item.pm25_vs_normal >= 2 ? 'warn' : 'ok';
      return [{ id: point.id, title: item.name, meta: `${statementWords(item, (k, d, o) => t(k, { defaultValue: d, ...o }))} · ${item.latitude.toFixed(3)}, ${item.longitude.toFixed(3)}`, status: item.status, kind: 'station' as const, severity: tone === 'warn' ? 2 : 0, time: item.last_heard ?? undefined, tone }];
    }
    if (point.id.startsWith('s')) {
      const item = signals.data?.items.find(row => row.id === Number(point.id.slice(1)));
      if (!item) return [];
      return [{ id: point.id, title: t('rung.signal', 'Satellite signal'), meta: `${item.satellite} · ${formatWhen(item.acq_datetime)} · ${item.latitude.toFixed(3)}, ${item.longitude.toFixed(3)}`, status: t('rung.signal', 'Unconfirmed'), kind: 'signal' as const, severity: 1, time: item.acq_datetime, tone: 'unconfirmed' as const }];
    }
    if (point.id.startsWith('seen-')) return [{ id: point.id, title: t('map.fire_seen', 'Fire detected'), meta: `${t('map.mode_demo', 'Archive')} · ${demoDay ?? ''} · ${point.lat.toFixed(3)}, ${point.lon.toFixed(3)}`, status: t('map.mode_demo', 'Archive'), kind: 'archive' as const, severity: 2, tone: 'danger' as const }];
    if (point.id.startsWith('f')) {
      const f = fires.data?.items.find(row => `f${row.id}` === point.id);
      if (!f) return [];
      const name = t('map.chip_fire', 'Fire {{name}}', { name: fireName(f, (k, d, o) => t(k, { defaultValue: d, ...o })) });
      return [{ id: point.id, title: name, meta: `${formatWhen(f.last_seen)} · ${f.lat.toFixed(3)}, ${f.lon.toFixed(3)}`, status: t(`fires.st_${f.status}`, f.status), kind: 'fire' as const, severity: f.status === 'growing' ? 3 : 2, time: f.last_seen, age: ageText(f.last_seen), tone: 'danger' as const, lat: f.lat, lon: f.lon }];
    }
    if (point.id.startsWith('a')) {
      const item = news.data?.items.find(row => `a${row.id}` === point.id);
      if (!item) return [];
      return [{ id: point.id, title: item.title, meta: `GDACS · ${formatWhen(item.updated)}`, status: t(`map.news_type.${item.type}`, NEWS_TYPE[item.type]), kind: 'news' as const, severity: item.level === 'Red' ? 4 : item.level === 'Orange' ? 3 : 1, time: item.updated, age: ageText(item.updated), tone: item.level === 'Green' ? 'muted' as const : 'warn' as const, lat: item.lat, lon: item.lon }];
    }
    return [];
  }), [points, incidents.data, stations.data, signals.data, fires.data, news.data, demoDay, t]);
  const eventLoading = !demo && (incidents.isLoading || showStations && stations.isLoading || layers.has('signals') && (signals.isLoading || fires.isLoading));
  const eventError = !demo && (incidents.isError || showStations && stations.isError || layers.has('signals') && (signals.isError || fires.isError));
  const selectedRecord = eventRecords.find(record => record.id === selected);
  const fitBoundsKey = `${region || 'all'}:${demo ? `${demoDay ?? 'archive'}:${demoState || 'all'}` : 'live'}`;
  const selectRecord = (id: string | null) => {
    setSelected(id); setMobileRailOpen(id !== null);
    const record = eventRecords.find(item => item.id === id);
    if (record && (record.kind === 'fire' || record.kind === 'news') && record.lat != null && record.lon != null) mapInstance?.flyTo({ center: [record.lon, record.lat], zoom: Math.max(mapInstance.getZoom(), 8), animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches });
  };
  const backToEvents = () => { setSelected(null); setMobileRailOpen(true); };

  useEffect(() => {
    if (view !== 'map' || !mapInstance) return;
    const frame = requestAnimationFrame(() => mapInstance.resize());
    return () => cancelAnimationFrame(frame);
  }, [view, mapInstance]);

  const listed = sortFeed(eventRecords, order);
  const railRows = listed.filter(record => tab === 'all' || record.kind === tab);
  const row = (record: EventRecord) => {
    const iconTone = record.tone === 'danger' ? 'text-danger bg-danger-tint' : record.tone === 'warn' ? 'text-warn bg-warn-tint' : record.tone === 'ok' ? 'text-ok bg-ok-tint' : record.tone === 'unconfirmed' ? 'text-unconfirmed bg-unconfirmed-tint' : 'text-ink-muted bg-surface-2';
    const Icon = record.kind === 'station' ? Radio : record.kind === 'signal' ? Satellite : record.kind === 'news' ? Newspaper : Flame;
    return <li key={record.id}><button type="button" aria-pressed={selected === record.id} onClick={() => { selectRecord(record.id); setView('map'); }} className={`flex min-h-[4.25rem] w-full items-center gap-3 border-b border-line px-3 py-2.5 text-left hover:bg-surface-2 ${selected === record.id ? 'bg-action-tint' : 'bg-surface'}`}>
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-rq ${iconTone}`}><Icon aria-hidden="true" size={18} /></span>
      <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-0.5"><span className="font-semibold leading-tight">{record.title}</span><span className={`rounded-full border border-line px-2 py-0.5 text-xs text-ink-muted ${record.tone === 'danger' ? 'border-danger/40 text-danger' : record.tone === 'warn' ? 'border-warn/50 text-warn' : ''}`}>{record.status}</span></span><span className="mt-1 block truncate text-xs leading-5 text-ink-muted">{record.meta}</span></span>
    </button></li>;
  };
  const eventRows = listed.map(row);

  return (
    <div className="relative isolate z-0 h-[calc(100dvh-7.5rem)] min-h-[28rem] w-full overflow-hidden bg-canvas md:h-[calc(100dvh-3.5rem)]">
      <header className="absolute left-3 top-3 z-20 flex items-center justify-between gap-3 rounded-panel border border-line bg-surface/95 px-3 py-2 shadow-lg backdrop-blur-sm group-data-[map-nav-open=true]:left-56">
        <div className="min-w-0"><h1 className="text-2xl font-bold tracking-tight">{t('nav.map')}</h1><p className="mt-0.5 text-sm text-ink-muted">{chosen ? chosen.name : t('ops.all_communities', 'All communities')}</p></div>
        <div role="group" aria-label={t('map.view', 'View')} className="inline-flex rounded-rq border border-control bg-surface p-1">
          {(['map', 'list'] as const).map(item => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)} className={'inline-flex min-h-10 items-center gap-2 rounded-rq px-3 text-sm font-semibold ' + (view === item ? 'bg-action text-on-action' : 'text-ink-muted hover:bg-surface-2')}>{item === 'map' ? <MapIcon aria-hidden="true" size={16} /> : <List aria-hidden="true" size={16} />}{item === 'map' ? t('map.map', 'Map') : t('map.list', 'List')}</button>)}
        </div>
      </header>

      <section aria-label={t('map.controls', 'Map controls')} className={view === 'map' ? 'absolute left-3 top-[5.5rem] z-20 w-fit max-w-[calc(100%-4.5rem)] max-h-[42dvh] space-y-3 overflow-y-auto rounded-panel border border-line bg-surface/95 px-3 py-3 shadow-lg backdrop-blur-sm sm:px-4 lg:max-w-[min(56rem,calc(100%-26rem))] group-data-[map-nav-open=true]:left-56 group-data-[map-nav-open=true]:lg:max-w-[min(56rem,calc(100%-40rem))]' : 'hidden'}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2"><span className="text-xs font-semibold text-ink-muted">{t('map.mode', 'Data')}</span><div role="group" aria-label={t('map.mode', 'Data')} className="inline-flex rounded-rq border border-control p-1">{([false, true] as const).map(on => <button key={String(on)} type="button" aria-pressed={demo === on} onClick={() => { setDemo(on); setSelected(null); setMobileRailOpen(false); if (on) setAdvancedOpen(true); }} className={'min-h-9 rounded-rq px-3 text-sm font-semibold ' + (demo === on ? 'bg-action text-on-action' : 'text-ink-muted hover:bg-surface-2')}>{on ? t('map.mode_demo', 'Demo (archive)') : t('map.mode_live', 'Live')}</button>)}</div></div>
          <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="text-xs font-semibold text-ink-muted">{t('map.preset', 'What to show')}</span><div role="group" aria-label={t('map.preset', 'What to show')} className="inline-flex rounded-rq border border-control p-1">{PRESETS.map(item => <button key={item.id} type="button" aria-pressed={preset === item.id} onClick={() => setPreset(item.id)} className={'min-h-9 rounded-rq px-3 text-sm font-semibold ' + (preset === item.id ? 'bg-action text-on-action' : 'text-ink-muted hover:bg-surface-2')}>{t('map.preset.' + item.id, item.label)}</button>)}</div></div>
          <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="text-xs font-semibold text-ink-muted">{t('map.window', 'Time window')}</span><div role="group" aria-label={t('map.window', 'Time window')} className="inline-flex rounded-rq border border-control p-1">{TIME_WINDOWS.map(item => <button key={item} type="button" aria-pressed={hours === item} onClick={() => setHours(item)} className={'min-h-9 rounded-rq px-3 text-sm font-semibold ' + (hours === item ? 'bg-action text-on-action' : 'text-ink-muted hover:bg-surface-2')}>{item ? item + ' h' : t('map.today', 'Today')}</button>)}</div></div>
        </div>

        <details open={advancedOpen} onToggle={event => setAdvancedOpen(event.currentTarget.open)} className="group border-t border-line pt-2">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold"><span>{t('map.layers_settings', 'Layers & map settings')}</span><span aria-hidden="true" className="text-lg text-ink-muted">⌄</span></summary>
          <div className="grid gap-4 border-t border-line pt-3 sm:grid-cols-2 xl:grid-cols-4">
            <section className="space-y-2" aria-label={t('map.layers', 'Layers')}>
              <h2 className="text-sm font-bold">{t('map.layers', 'Layers')}</h2>
              <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={showWind} onChange={e => setShowWind(e.target.checked)} className="h-4 w-4" />{t('map.wind_flow', 'Animated wind')}</label>
              <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={showStations} onChange={e => setShowStations(e.target.checked)} className="h-4 w-4" />{t('map.stations', 'Lookout stations')}</label>
              <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={showBearings} onChange={e => setShowBearings(e.target.checked)} className="h-4 w-4" />{t('map.bearings', 'Where reports point')}</label>
              <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={showNews} onChange={e => setShowNews(e.target.checked)} className="h-4 w-4" />{t('map.news_layer', 'India disaster alerts')}</label>
              {demo && <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={showFires} onChange={e => setShowFires(e.target.checked)} className="h-4 w-4" />{t('map.demo_fires', 'Fires detected')}</label>}
            </section>

            <section className="space-y-2" aria-label={t('basemap.label', 'Basemap')}>
              <h2 className="text-sm font-bold">{t('basemap.label', 'Basemap')}</h2>
              {satelliteEnabled ? <div role="radiogroup" aria-label={t('basemap.label', 'Basemap')} className="inline-flex rounded-rq border border-control p-1"><button type="button" role="radio" aria-checked={basemapType === 'map'} onClick={() => setBasemapType('map')} className={'min-h-9 rounded-rq px-3 text-sm font-semibold ' + (basemapType === 'map' ? 'bg-action text-on-action' : 'text-ink-muted')}>{t('basemap.map', 'Map')}</button><button type="button" role="radio" aria-checked={basemapType === 'satellite'} onClick={() => setBasemapType('satellite')} className={'min-h-9 rounded-rq px-3 text-sm font-semibold ' + (basemapType === 'satellite' ? 'bg-action text-on-action' : 'text-ink-muted')}>{t('basemap.satellite', 'Satellite')}</button></div> : <p className="text-sm text-ink-muted">{t('basemap.map', 'Map')} · {t('basemap.satellite_unavailable', 'Satellite basemap unavailable')}</p>}
              {satelliteFailed && <Notice kind="warning">{t('basemap.offline_notice', 'Satellite tiles are not available offline. Switching to map.')}</Notice>}
            </section>

            <section className="space-y-2" aria-label={demo ? t('map.archive_controls', 'Archive controls') : t('map.data_sources', 'Data sources')}>
              {demo ? <><h2 className="text-sm font-bold">{t('map.archive_controls', 'Archive controls')}</h2>
                {scenes.length > 0 && <label className="block text-sm">{t('forecast.scene_pick', 'Scene')}<select value={sceneId ?? ''} onChange={e => { const sc = scenes.find(x => x.id === e.target.value); setSceneId(e.target.value); if (sc) { setDemoDate(sc.date); setDemoState(sc.state); } else setDemoState(''); setSelected(null); }} className="mt-1 min-h-10 w-full rounded-rq border border-control bg-surface px-2">{scenes.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}<option value="">{t('forecast.scene_all', 'Whole country')}</option></select></label>}
                <label className="block text-sm">{t('forecast.state', 'State')}<select value={demoState} onChange={e => { setDemoState(e.target.value); setSceneId(scenes.find(x => x.date === demoDay && x.state === e.target.value)?.id ?? ''); setSelected(null); }} className="mt-1 min-h-10 w-full rounded-rq border border-control bg-surface px-2"><option value="">{t('forecast.all', 'All')}</option>{demoStates.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
                {demoDates.data && <label className="block text-sm">{t('map.demo_day', 'Day')}<select value={demoDay ?? ''} onChange={e => { setDemoDate(e.target.value); setSceneId(''); setDemoState(''); setSelected(null); }} className="mt-1 min-h-10 w-full rounded-rq border border-control bg-surface px-2">{demoDates.data.dates.map(d => <option key={d} value={d}>{d}</option>)}</select></label>}
              </> : <><h2 className="text-sm font-bold">{t('map.data_sources', 'Data sources')}</h2><Chip label={t('map.stations', 'Stations')} status={!showStations ? 'off' : stations.isError ? 'error' : stations.isLoading ? 'loading' : 'ok'} />{showBearings && bearings.data && <p role="status" className="text-sm text-ink-muted">{bearings.data.wedges.length === 0 ? t('map.bearings_none', 'No recent reports with a direction.') : t('map.bearings_count', { count: bearings.data.wedges.length, areas: bearings.data.areas.length, defaultValue: '{{count}} recent reports with a direction, {{areas}} areas where they agree.' }) + ' ' + bearings.data.label}</p>}</>}
            </section>
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2"><Chip label={t('map.satellite', 'Satellite')} freshness={signals.data?.freshness} status={!layers.has('signals') ? 'off' : signals.isError ? 'error' : signals.isLoading ? 'loading' : 'ok'} /><Link to="/ops/satellite" className="min-h-9 text-sm font-semibold underline underline-offset-2">{t('map.satellite_list', 'All satellite detections')}</Link><Chip label={t('map.weather', 'Weather')} freshness={wind.data?.freshness} status={wind.isError ? 'error' : wind.isLoading ? 'loading' : 'ok'} />{wind.data && typeof wind.data.wind_speed_ms === 'number' && <span className="text-sm text-ink-muted" role="status">{t('map.wind', { speed: wind.data.wind_speed_ms.toFixed(1), dir: Math.round(wind.data.wind_dir_deg), defaultValue: 'Wind {{speed}} m/s from {{dir}}°' })} · {t('map.read_at', 'read')} {formatWhen(wind.data.valid_time)}</span>}</div>
      </section>

      {demo && (demoDates.isError || demoForecast.isError) && <Notice kind="warning">{t('map.demo_off', 'The archive could not be loaded.')}</Notice>}
      {wind.isLoading && <p role="status" className="text-sm text-ink-muted">{t('map.loading_weather', 'Updating weather…')}</p>}
      {wind.isError && <Notice kind="warning">{t('map.weather_off', 'Weather is not available right now.')}</Notice>}
      {signals.isError && layers.has('signals') && <Notice kind="warning">{t('map.signals_off', 'Satellite signals are not available right now.')}</Notice>}
      {stations.isError && showStations && <Notice kind="warning">{t('stations.not_available', 'Lookout station data is not available right now.')}</Notice>}
      {notices.isError && layers.has('advisories') && <Notice kind="warning">{t('map.advisories_off', 'Advisories are not available right now.')}</Notice>}
      {showWind && <WindLayer map={view === 'map' ? mapInstance : null} grid={windGrid.data} onSatellite={basemapType === 'satellite'} />}
      <div className={view === 'map' ? 'absolute inset-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem]' : 'hidden'}>
        <div className="relative min-w-0 space-y-3">
          <MapView onMapReady={setMapInstance} onTileOverlayError={() => imagery.setTileFailed(true)} label={t('nav.map')} points={points} polygons={polygons} selectedId={selected} onSelect={selectRecord} detailFromZoom={7} bounds={bounds} fitBoundsKey={fitBoundsKey} className="h-full min-h-[26rem]" basemapStyle={currentBasemapStyle} tileOverlay={imagery.tileOverlay} terrain3D={imagery.terrain3D}>
            <EventPins map={mapInstance} records={eventRecords} selected={selected} onSelect={selectRecord} />
            <button type="button" onClick={() => bounds && mapInstance?.fitBounds(bounds, { padding: 48, maxZoom: 13, animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches })} disabled={!bounds} className="absolute bottom-3 right-3 z-10 inline-flex min-h-10 items-center gap-2 rounded-rq border border-line bg-surface px-3 text-sm font-semibold shadow-md disabled:opacity-50"><LocateFixed aria-hidden="true" size={16} />{t('map.fit_results', 'Fit results')}</button>
            <button type="button" aria-expanded={mobileRailOpen} onClick={() => setMobileRailOpen(value => !value)} className="absolute bottom-3 left-1/2 z-10 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-bold shadow-md lg:hidden">{mobileRailOpen ? t('map.close_events', 'Close events') : t('map.events', 'Events') + ' · ' + eventRecords.length}</button>
          </MapView>
        </div>

        <aside aria-label={t('map.events', 'Events')} className={(mobileRailOpen ? 'fixed inset-x-2 bottom-20 z-40 max-h-[70dvh] flex' : 'hidden') + ' min-h-0 flex-col overflow-hidden rounded-panel border border-line bg-surface shadow-xl lg:relative lg:inset-auto lg:z-auto lg:flex lg:max-h-none lg:shadow-none'}>
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-3">
            {selected ? <button type="button" onClick={backToEvents} className="inline-flex min-h-10 items-center gap-2 font-semibold"><ArrowLeft aria-hidden="true" size={17} />{t('map.back_events', 'Back to events')}</button> : <div><h2 className="font-bold">{t('map.events_on_map', 'Events on map')}</h2><p className="text-xs text-ink-muted">{t('map.loaded_records', 'Loaded records for visible layers and time range')}</p></div>}
            <span className="rounded-full bg-surface-2 px-2.5 py-1 text-sm font-semibold tabular-nums">{railRows.length}</span>
            <button type="button" onClick={() => setMobileRailOpen(false)} aria-label={t('map.close_events', 'Close events')} className="flex size-10 shrink-0 items-center justify-center rounded-rq text-ink-muted hover:bg-surface-2 lg:hidden">×</button>
          </div>
          {!selected && !demo && <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <div role="group" aria-label={t('map.feed', 'What to list')} className="inline-flex rounded-rq border border-control p-1">{(['all', 'fire', 'news'] as const).map(item => <button key={item} type="button" aria-pressed={tab === item} onClick={() => setTab(item)} className={'min-h-9 rounded-rq px-3 text-sm font-semibold ' + (tab === item ? 'bg-action text-on-action' : 'text-ink-muted hover:bg-surface-2')}>{item === 'all' ? t('map.feed_all', 'All') : item === 'fire' ? t('map.feed_fires', 'Fires') : t('map.feed_news', 'News')}</button>)}</div>
            <select aria-label={t('map.order', 'Order')} value={order} onChange={e => setOrder(e.target.value as FeedOrder)} className="min-h-11 rounded-rq border border-control bg-surface px-2 text-sm"><option value="recent">{t('map.order_recent', 'Newest')}</option><option value="severity">{t('map.order_severity', 'Severity')}</option></select>
          </div>}
          {!selected && tab !== 'fire' && showNews && (news.isError || news.data?.partial) && <p role="status" className="border-b border-line px-3 py-2 text-sm text-warn">{news.isError ? t('map.news_off', 'Disaster alerts are not available right now.') : t('map.news_partial', 'Some disaster alerts could not be loaded.')}</p>}
          {selected ? <section aria-label={t('map.selected', 'Selected')} data-testid="selected" className="min-h-0 flex-1 overflow-y-auto p-4">
            {selectedIncident && <IncidentPreview basic={selectedIncident} />}
            {selectedStation && <div className="space-y-3"><div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-xl">{selectedStation.name}</h2><span className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold capitalize">{selectedStation.status}</span></div><p>{statementWords(selectedStation, (k, d, o) => t(k, { defaultValue: d, ...o }))}</p><dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-3 text-sm"><dt className="text-ink-muted">{t('map.coordinates', 'Coordinates')}</dt><dd className="font-mono">{selectedStation.latitude.toFixed(4)}, {selectedStation.longitude.toFixed(4)}</dd><dt className="text-ink-muted">{t('stations.last_heard', 'Last heard')}</dt><dd>{selectedStation.last_heard ? formatWhen(selectedStation.last_heard) : t('stations.never', 'Never')}</dd><dt className="text-ink-muted">{t('stations.node', 'Node')}</dt><dd>#{selectedStation.node_id}</dd></dl><Link to={'/ops/stations/' + selectedStation.id} className="inline-flex min-h-11 items-center rounded-rq bg-action px-4 font-bold text-on-action">{t('map.station_open', 'Open the station')}</Link></div>}
            {selectedSignal && <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl"><RungBadge rung="signal" age={ageText(selectedSignal.acq_datetime)} /></h2><span className="rounded-full border border-unconfirmed/40 bg-unconfirmed-tint px-2.5 py-1 text-xs font-semibold text-unconfirmed">{t('map.unconfirmed', 'Unconfirmed')}</span></div><p>{t('map.signal_note', 'Heat seen from space. It is not a confirmed fire until staff check it.')}</p><dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-3 text-sm"><dt className="text-ink-muted">{t('map.source', 'Source')}</dt><dd>{selectedSignal.satellite}</dd><dt className="text-ink-muted">{t('map.observed_at', 'Observed')}</dt><dd>{formatWhen(selectedSignal.acq_datetime)}</dd><dt className="text-ink-muted">{t('map.coordinates', 'Coordinates')}</dt><dd className="font-mono">{selectedSignal.latitude.toFixed(4)}, {selectedSignal.longitude.toFixed(4)}</dd>{selectedSignal.frp != null && <><dt className="text-ink-muted">{t('map.frp', 'Fire radiative power')}</dt><dd>{selectedSignal.frp}</dd></>}</dl></div>}
            {selectedArchiveFire && <div className="space-y-3"><h2 className="text-xl">{t('map.fire_seen', 'Fire detected')}</h2><p>{t('map.archive_fire_note', 'Observed fire cell in the selected archive. Live map records are hidden in this mode.')}</p><dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-line pt-3 text-sm"><dt className="text-ink-muted">{t('map.date', 'Date')}</dt><dd>{demoDay}</dd><dt className="text-ink-muted">{t('map.coordinates', 'Coordinates')}</dt><dd className="font-mono">{selectedArchiveFire.lat.toFixed(4)}, {selectedArchiveFire.lon.toFixed(4)}</dd></dl></div>}
            {selectedFire && <FireDetailCard fire={selectedFire} />}
            {selectedNews && <NewsDetailCard item={selectedNews} />}
            {selected && !selectedIncident && !selectedStation && !selectedSignal && !selectedFire && !selectedNews && !selectedArchiveFire && <p className="text-sm text-ink-muted">{selectedRecord?.title ?? t('map.selection_unavailable', 'This record is no longer available in the current results.')}</p>}
          </section> : <div className="min-h-0 flex-1 overflow-y-auto">
            {eventError && <p role="alert" className="flex items-start gap-2 border-b border-warn/50 bg-warn-tint px-3 py-2 text-sm"><AlertTriangle aria-hidden="true" className="mt-0.5 shrink-0" size={16} />{t('map.partial_records', 'Some map records could not be loaded. Available records are shown.')}</p>}
            {eventLoading && !eventRecords.length ? <p role="status" className="p-4 text-sm text-ink-muted">{t('map.loading_records', 'Loading map records…')}</p> : railRows.length ? <ul>{railRows.map(row)}</ul> : <p className="p-4 text-sm text-ink-muted">{demo ? t('map.archive_no_events', 'No detected fires in this archive view.') : t('map.none', 'Nothing in this view. Try a wider time range or turn on a layer.')}</p>}
          </div>}
          <details className="border-t border-line p-3">
            <summary className="min-h-9 cursor-pointer font-semibold">{t('map.legend', 'Legend')}</summary>
            <div className="pt-2"><Legend kinds={['signal', 'station_ok', 'station_high', 'station_off', 'report', 'verified', 'responding', 'contained']} /></div>
          </details>
        </aside>
      </div>

      {view === 'list' && <section className="absolute inset-x-3 bottom-3 top-[5.5rem] z-30 grid gap-3 overflow-y-auto bg-canvas lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div data-testid="map-list" className="overflow-hidden rounded-panel border border-line bg-surface"><header className="border-b border-line px-4 py-3"><h2 id="map-list-title" className="font-bold">{t('map.same_items', 'The same items as a list')}</h2><p className="text-sm text-ink-muted">{t('map.loaded_records', 'Loaded records for visible layers and time range')}</p></header>{eventError && <p role="alert" className="px-4 py-2 text-sm text-warn">{t('map.partial_records', 'Some map records could not be loaded. Available records are shown.')}</p>}{eventLoading && !eventRecords.length ? <p role="status" className="p-4 text-sm text-ink-muted">{t('map.loading_records', 'Loading map records…')}</p> : eventRecords.length ? <ul className="max-h-[70vh] overflow-y-auto">{eventRows}</ul> : <p className="p-4 text-sm text-ink-muted">{t('map.none', 'Nothing in this view. Try a wider time range or turn on a layer.')}</p>}</div>
        <div className="rounded-panel border border-line bg-surface p-3"><Legend kinds={['signal', 'station_ok', 'station_high', 'station_off', 'report', 'verified', 'responding', 'contained']} /></div>
      </section>}
      <details data-testid="ops-imagery-control" className="absolute bottom-20 left-3 z-20 w-fit max-w-[min(34rem,calc(100%-1.5rem))] rounded-panel border border-line bg-surface/95 p-2 shadow-xl backdrop-blur-sm open:w-[min(34rem,calc(100%-1.5rem))] md:bottom-3 group-data-[map-nav-open=true]:left-56">
        <summary className="flex min-h-10 cursor-pointer items-center gap-2 px-2 text-sm font-semibold"><Satellite aria-hidden="true" size={17} />{t('ops.imagery.title', 'Satellite imagery')}{imagery.selected && <span className="ml-auto text-xs text-ink-muted">{formatWhen(imagery.selected.captured_at)}</span>}</summary>
        <div className="max-h-[55dvh] overflow-auto"><OpsImageryControls map={mapInstance} imagery={imagery} /></div>
      </details>
    </div>
  );
}
