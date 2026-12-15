// The control-room Map (MAP_PLAN.md 14, decisions O1-O6): everything live in one picture, the Events list beside it, the item's reading when one is chosen.
// The map does not act: each reading opens the screen that owns the item. No satellite photo base map, no level paint. Everything satellite or reported is dashed blue "not confirmed".
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as RKey } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../app/http';
import { communityBox, useCommunities } from '../../lib/community';
import { ageText, rungOfStatus } from '../../ui/ladder';
import { Banner, BannerButton } from '../../ui/ground/Banner';
import { Advisory, Block, Btn, Head, Lim, Reading } from '../../ui/ground/Reading';
import { Row, Rows } from '../../ui/ground/Rows';
import { Sheet } from '../../ui/ground/Sheet';
import { ShellSlots } from '../../ui/ground/Shell';
import { Skeleton } from '../../ui/ground/Skeleton';
import { useBoard } from '../fires/api';
import { fireName, fireSub } from '../fires/model';
import { StatusMark } from '../fires/parts';
import { GROUP_ORDER, detSymbol, groupName, groupOf, type Group } from '../fires/satelliteGroups';
import { exampleItems, hhmm, fireMarks, type ExampleItem } from '../forecast/model';
import { PastExamplesMenu } from '../forecast/PastExamples';
import { useDates, useForecast } from '../forecast/api';
import { useTt } from '../forecast/tt';
import { applyDeclutter } from '../map/declutter';
import { boundsOf, type MapPoint, type MapPolygon } from '../map/geojson';
import { MapView, type MapMarker } from '../map/MapView';
import { alertMark, fireTag, incidentFlag } from '../map/opsMarks';
import { mast } from '../map/marks';
import { TIME_WINDOWS, minutesSinceMidnight, withinHours, type TimeWindow } from '../map/profiles';
import type { GroundKey } from '../map/style';
import { WindLayer, type MapInstance } from '../map/WindLayer';
import type { WindGrid } from '../map/windField';
import { markOf, shortSay, statementWords, groupOf as stationGroup } from '../stations/model';
import { useStations } from '../stations/api';
import { NEWS_TYPE, sortFeed, type NewsItem } from './eventFeed';
import { EventReading, type Ev } from './EventReading';
import { useIncidents, useOpsRegion } from './useOps';

const GroundSection = lazy(() => import('../map/GroundSection'));
type Hotspot = { id: number; satellite: string; acq_datetime: string; latitude: number; longitude: number; frp: number | null; age_minutes: number; quality_group?: Group | null; quality_reasons?: string[] | null };
type Freshness = { source: string; fetched_at: string; age_seconds: number; stale: boolean | null };
type Wind = { wind_speed_ms: number; wind_dir_deg: number; valid_time: string; freshness: Freshness };
type NoticeArea = { id: number; title: string; severity: string; area_geojson: { type: string; coordinates: number[][][] } | null };
type Bearings = { label: string; wedges: Array<{ incident_id: number; coords: Array<[number, number]> }>; areas: Array<{ incident_ids: number[]; count: number; area_km2: number; coords: Array<[number, number]> }> };

const LAYERS_KEY = 'tw.opsmap.layers';
const LAYER_DEFS: Array<[string, string, string?, boolean?]> = [
  ['incidents', 'Incidents'], ['fires', 'Fires from satellite'], ['dets', 'Satellite detections', 'not confirmed, all groups'], ['reports', 'Where reports point'],
  ['stations', 'Stations', 'illustrative, none deployed'], ['news', 'Outside alerts (GDACS)'], ['wind', 'Wind', undefined, false], ['notices', 'Notice areas'],
];
const GROUND_ITEMS: GroundKey[] = ['names', 'water', 'roads', 'contours', 'cut'];
const WORD: Record<string, string> = { 0: 'Today', 6: '6 h', 24: '24 h', 72: '3 days' };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const GROUPS = ['incident', 'fire', 'det', 'station', 'news'] as const;

function readLayers(): Record<string, boolean> {
  const out: Record<string, boolean> = Object.fromEntries(LAYER_DEFS.map(([id, , , on]) => [id, on ?? true]));
  try { const s = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? '{}'); for (const id of Object.keys(out)) if (typeof s[id] === 'boolean') out[id] = s[id]; } catch { /* defaults */ }
  return out;
}
const useOnline = () => { const [on, set] = useState(navigator.onLine); useEffect(() => { const a = () => set(true), b = () => set(false); window.addEventListener('online', a); window.addEventListener('offline', b); return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); }; }, []); return on; };

export function OpsMapPage() {
  const tt = useTt(); const region = useOpsRegion(); const communities = useCommunities(); const online = useOnline();
  const [params, setParams] = useSearchParams();
  const [hours, setHours] = useState<TimeWindow>(0);
  const [selected, setSelected] = useState<string | null>(() => params.get('event'));
  const [open, setOpen] = useState(() => params.has('event')); const [events, setEvents] = useState(true);
  const [order, setOrder] = useState<'kind' | 'newest'>('kind');
  const [layers, setLayers] = useState(readLayers);
  const [map, setMap] = useState<MapInstance | null>(null);
  const [replay, setReplay] = useState<ExampleItem | null>(null);
  const incidents = useIncidents(); const stations = useStations(); const fires = useBoard(false);
  const archive = useDates('archive'); const archived = useForecast(replay ? replay.date : null, 'archive');
  const chosen = (communities.data?.items ?? []).find(c => c.slug === region);
  const box = chosen ? communityBox(chosen) : [74, 15.6, 87.9, 26.9] as [number, number, number, number];
  const since = hours || Math.max(1, Math.ceil(minutesSinceMidnight() / 60));
  const dets = useQuery({ queryKey: ['map-hotspots', box.join(), hours], retry: false, enabled: layers.dets && !replay, refetchInterval: 5 * 60_000,
    queryFn: () => api<{ items: Hotspot[]; freshness: Freshness }>(`/api/hotspots?min_lon=${box[0]}&min_lat=${box[1]}&max_lon=${box[2]}&max_lat=${box[3]}&since_hours=${since}`).then(r => hours ? r : { ...r, items: r.items.filter(i => i.age_minutes <= minutesSinceMidnight()) }) });
  const news = useQuery({ queryKey: ['ops-news'], retry: false, staleTime: 15 * 60_000, refetchInterval: 15 * 60_000, enabled: layers.news && !replay, queryFn: () => api<{ items: NewsItem[]; partial: boolean }>('/api/ops/events/news') });
  const wind = useQuery({ queryKey: ['map-wind', region], retry: false, queryFn: () => api<Wind>(`/api/weather/context?lat=${(box[1] + box[3]) / 2}&lon=${(box[0] + box[2]) / 2}`) });
  const windGrid = useQuery({ queryKey: ['map-wind-grid', 'india'], retry: false, staleTime: 25 * 60_000, refetchInterval: 30 * 60_000, enabled: layers.wind, queryFn: () => api<WindGrid & { freshness: Freshness }>('/api/weather/wind-grid?min_lon=66&min_lat=5&max_lon=100&max_lat=38&n=12') });
  const notices = useQuery({ queryKey: ['map-notices'], retry: false, enabled: layers.notices, queryFn: () => api<{ items: NoticeArea[] }>('/api/notices?status=published') });
  const bearings = useQuery({ queryKey: ['report-bearings', 6], retry: false, staleTime: 30_000, refetchInterval: 60_000, enabled: layers.reports && !replay, queryFn: () => api<Bearings>('/api/bearings?since_hours=6') });
  const setLayer = (id: string, on: boolean) => setLayers(prev => { const n = { ...prev, [id]: on }; try { localStorage.setItem(LAYERS_KEY, JSON.stringify(n)); } catch { /* this visit only */ } return n; });

  // ---- the events: one record per thing, the list and the map are made from the same ones
  const evs = useMemo<Ev[]>(() => {
    if (replay) return fireMarks(archived.data ?? { areas: [], fire_cells: [] } as never, undefined, 0).map(p => ({ id: p.id, kind: 'archive' as const, title: tt('map.fire_seen', 'Fire detected'), sub: `${replay.date} · ${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}`, lat: p.lat, lon: p.lon, group: 'det', chip: tt('map.archive', 'Archive'), unconfirmed: false }));
    const out: Ev[] = [];
    if (layers.incidents || layers.reports) for (const i of incidents.data ?? []) {
      if (i.latitude == null || i.longitude == null || (region && i.community_slug !== region)) continue;
      if (`i${i.id}` !== selected && (i.status === 'closed' || !withinHours(i.created_at, hours || since))) continue;
      if (i.status === 'reported' ? !layers.reports : !layers.incidents) continue;
      const word = tt(`rung.${rungOfStatus(i.status)}`, i.status);
      out.push({ id: `i${i.id}`, kind: 'incident', title: `${tt('map.incident', 'Incident')} ${i.id}`, sub: `${word} · ${tt(`ops.preview.source_${i.source}`, i.source)} · ${hhmm(i.observed_at ?? i.created_at)}`, lat: i.latitude, lon: i.longitude, time: i.observed_at ?? i.created_at, group: 'incident',
        chip: word, unconfirmed: i.status === 'reported', to: `/ops/incidents/${i.id}`, open: tt('map.open_incident', 'Open incident'), body: i.notes || tt('map.no_notes', 'No note was written.'), km: i.status === 'reported' ? 0 : i.status === 'contained' ? 2 : 1 });
    }
    if (layers.fires) for (const f of fires.data?.items ?? []) {
      if (region && !(f.lon >= box[0] && f.lon <= box[2] && f.lat >= box[1] && f.lat <= box[3])) continue;
      out.push({ id: `f${f.id}`, kind: 'fire', title: tt('map.chip_fire', 'Fire {{name}}', { name: fireName(f, tt) }), sub: fireSub(f, tt), lat: f.lat, lon: f.lon, time: f.last_seen, group: 'fire', chip: tt(`fires.st_${f.status}`, f.status), unconfirmed: !f.mark,
        to: `/ops/fires/${f.id}`, open: tt('map.open_fire', 'Open fire'), body: `${tt('map.fire_saw', '{{n}} detections on {{p}} passes, about {{a}} km².', { n: f.n_det, p: f.n_passes, a: f.area_km2 })}${f.nearest ? ` ${f.nearest.name} is ${f.nearest.km} km from the edge.` : ''}`, km: f.status === 'growing' ? 0 : 1 });
    }
    if (layers.dets) for (const d of dets.data?.items ?? []) out.push({ id: `s${d.id}`, kind: 'det', title: `${tt('fires.detection', 'Detection')} · ${hhmm(d.acq_datetime)}`, sub: `${groupName(groupOf(d), tt)} · ${d.latitude.toFixed(2)}, ${d.longitude.toFixed(2)}`, lat: d.latitude, lon: d.longitude, time: d.acq_datetime,
      group: 'det', chip: groupName(groupOf(d), tt), unconfirmed: true, detGroup: groupOf(d), reasons: d.quality_reasons, body: tt('map.det_note', 'Heat seen from space. It is not a confirmed fire until a person checks it.'), km: GROUP_ORDER.indexOf(groupOf(d)) });
    if (layers.stations) for (const s of stations.data?.items ?? []) { const g = stationGroup(s); out.push({ id: `t${s.id}`, kind: 'station', title: s.name, sub: shortSay(s, tt), lat: s.latitude, lon: s.longitude, time: s.last_heard ?? undefined, group: 'station', chip: g === 'check' ? tt('map.to_check', 'to check') : g === 'silent' ? tt('map.silent', 'silent') : tt('map.normal', 'normal'), unconfirmed: false, to: `/ops/stations/${s.id}`, open: tt('map.open_station', 'Open station'), body: statementWords(s, tt), km: g === 'check' ? 0 : g === 'silent' ? 1 : 2 }); }
    if (layers.news) for (const n of news.data?.items ?? []) out.push({ id: `a${n.id}`, kind: 'news', title: n.title, sub: `GDACS · ${tt(`map.news_type.${n.type}`, NEWS_TYPE[n.type])} · ${n.level}`, lat: n.lat, lon: n.lon, time: n.updated, group: 'news', chip: n.level, unconfirmed: false, news: n, body: `${tt(`map.news_type.${n.type}`, NEWS_TYPE[n.type])}, ${n.level} alert`, km: n.level === 'Red' ? 0 : 1 });
    return out;
  }, [replay, archived.data, layers, incidents.data, fires.data, dets.data, stations.data, news.data, region, hours, since, selected, box.join()]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ev = evs.find(e => e.id === selected) ?? null;

  // ---- the map
  const choose = useCallback((id: string | null) => {
    setSelected(id); if (id) setOpen(true);
    const e = evs.find(x => x.id === id); if (e && map) map.flyTo({ center: [e.lon, e.lat], zoom: Math.max(map.getZoom(), 9), animate: !reduced() });
  }, [evs, map]);
  useEffect(() => { const next = new URLSearchParams(params); if (selected && !replay) next.set('event', selected); else next.delete('event'); if (next.toString() !== params.toString()) setParams(next, { replace: true }); }, [selected, replay, params, setParams]);
  const markers = useMemo<MapMarker[]>(() => evs.flatMap((e): MapMarker[] => {
    const sel = e.id === selected; const lbl = `${e.title}, ${e.chip}${e.unconfirmed ? ', not confirmed' : ''}`;
    if (e.kind === 'incident') return [{ id: e.id, lon: e.lon, lat: e.lat, anchor: 'bottom-left', element: incidentFlag(e.title, e.unconfirmed ? tt('map.not_confirmed', 'not confirmed') : e.chip, e.unconfirmed ? 'unc' : e.chip === tt('rung.contained', 'Contained') ? 'done' : 'responding', lbl, () => choose(e.id), sel) }];
    if (e.kind === 'fire') return [{ id: e.id, lon: e.lon, lat: e.lat, anchor: 'bottom-left', element: fireTag(e.title, e.sub, lbl, () => choose(e.id), sel) }];
    if (e.kind === 'news') return [{ id: e.id, lon: e.lon, lat: e.lat, anchor: 'bottom-left', element: alertMark(`GDACS · ${e.chip}`, tt('map.context', 'context'), lbl, () => choose(e.id), sel) }];
    if (e.kind === 'station') { const st = stations.data?.items.find(s => `t${s.id}` === e.id)!; const el = mast(e.title, markOf(st), sel); el.dataset.pri = String(10 + (sel ? 100 : 0) + (e.chip === 'to check' ? 15 : 0)); el.setAttribute('role', 'button'); el.setAttribute('aria-label', `Station ${lbl}, illustrative`); el.tabIndex = -1; el.addEventListener('click', ev2 => { ev2.stopPropagation(); choose(e.id); }); return [{ id: e.id, lon: e.lon, lat: e.lat, anchor: 'bottom-left', element: el }]; }
    return [];
  }), [evs, selected, choose, stations.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const points = useMemo<MapPoint[]>(() => evs.filter(e => e.kind === 'det' || e.kind === 'archive').map(e => ({ id: e.id, lat: e.lat, lon: e.lon, symbol: e.kind === 'archive' ? 'signal_likely' as const : detSymbol(e.detGroup!), ageMinutes: undefined })), [evs]);
  const polygons = useMemo<MapPolygon[]>(() => {
    if (replay) return [];
    const out: MapPolygon[] = [];
    if (layers.fires) for (const f of fires.data?.items ?? []) out.push({ id: `b${f.id}`, tone: 'foot', ring: [[f.bbox[0], f.bbox[1]], [f.bbox[2], f.bbox[1]], [f.bbox[2], f.bbox[3]], [f.bbox[0], f.bbox[3]]] });   // shortcut: the fire's box, not its pixels
    if (layers.reports && bearings.data) { for (const w of bearings.data.wedges) out.push({ id: `bw${w.incident_id}`, ring: w.coords, tone: 'envelope' }); for (const [i, a] of bearings.data.areas.entries()) out.push({ id: `ba${i}`, ring: a.coords, tone: 'envelope', label: tt('map.bearing_area', '{{count}} reports point here, not confirmed', { count: a.count }) }); }
    if (layers.notices) for (const n of notices.data?.items ?? []) if (n.area_geojson?.coordinates?.[0]) out.push({ id: `n${n.id}`, ring: n.area_geojson.coordinates[0] as Array<[number, number]>, tone: 'notice', label: n.title });
    return out;
  }, [replay, layers, fires.data, bearings.data, notices.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const bounds = useMemo(() => boundsOf(evs.length ? evs.filter(e => e.kind !== 'news').map(e => ({ lat: e.lat, lon: e.lon })) : [{ lat: box[1], lon: box[0] }, { lat: box[3], lon: box[2] }]), [evs, box.join()]);   // eslint-disable-line react-hooks/exhaustive-deps
  const linked = useRef({ id: params.get('event') }); const linkEv = linked.current.id ? evs.find(e => e.id === linked.current.id) : undefined;
  const waiting = !!linked.current.id && !linkEv && (incidents.isLoading || fires.isLoading);
  const mapBounds: [[number, number], [number, number]] | null = linkEv ? [[linkEv.lon - 0.4, linkEv.lat - 0.3], [linkEv.lon + 0.4, linkEv.lat + 0.3]] : waiting ? null : bounds;
  useEffect(() => { if (!map) return; const run = () => applyDeclutter(map.getContainer()); run(); map.on('moveend', run); return () => { map.off('moveend', run); }; }, [map, markers]);

  // ---- the ground section
  const path = useMemo<Array<[number, number]> | null>(() => {
    if (ev?.kind === 'news') return null;
    if (ev) return [[ev.lon - 0.06, ev.lat], [ev.lon + 0.06, ev.lat]];
    const here = evs.filter(e => e.kind !== 'news'); if (!here.length) return null;
    const lat = (Math.min(...here.map(e => e.lat)) + Math.max(...here.map(e => e.lat))) / 2; const w = Math.min(...here.map(e => e.lon)) - 0.05, e2 = Math.max(...here.map(e => e.lon)) + 0.05;
    return [[w, lat], [e2, lat]];
  }, [ev, evs]);
  const section = (
    <Suspense fallback={null}>{ev?.kind === 'news' ? <div className="prof"><div className="prof-h"><b>{tt('forecast.ground_section', 'Ground section')}</b><span className="profS">{tt('map.no_section_alert', 'No ground section for an outside alert')}</span></div></div>
      : path ? <GroundSection path={path} samples={120} title={ev ? tt('map.section_item', 'West to east through the chosen item') : tt('map.section_all', 'West to east through the events')} marks={[]} />
      : <div className="prof"><div className="prof-h"><b>{tt('forecast.ground_section', 'Ground section')}</b><span className="profS">{tt('map.section_none', 'Nothing on screen')}</span></div></div>}</Suspense>);

  // ---- context bar and chips
  const sources = { sat: !layers.dets ? 'off' : dets.isError ? 'down' : dets.isLoading ? '…' : dets.data ? hhmm(dets.data.freshness.fetched_at) : '…' };
  const age = (t: number) => (t ? hhmm(new Date(t).toISOString()) : '…');
  const chips = (
    <>
      {replay && <span className="chip replay"><b>REPLAY</b><span>{replay.date}</span></span>}
      {!online && <span className="chip offl"><b>{tt('map.offline', 'Offline')}</b> {tt('map.saved', 'saved')}</span>}
      {sources.sat === 'down' ? <span className="chip down">! {tt('map.sat_down', 'Satellite not loaded')}</span> : <span className="chip">{tt('map.satellite', 'Satellite')} <b>{sources.sat === 'off' ? tt('map.layer_off', 'layer off') : sources.sat}</b></span>}
      <span className="chip">{tt('map.incidents', 'Incidents')} <b>{layers.incidents ? age(incidents.dataUpdatedAt) : tt('map.layer_off', 'layer off')}</b></span>
      <span className="chip">{tt('map.stations', 'Stations')} <b>{layers.stations ? age(stations.dataUpdatedAt) : tt('map.layer_off', 'layer off')}</b></span>
      <span className="chip">{tt('map.weather', 'Weather')} <b>{wind.data ? hhmm(wind.data.freshness.fetched_at) : wind.isError ? tt('map.not_available', 'not available') : '…'}</b></span>
      <span className="chip">{tt('map.alerts', 'Alerts')} <b>{layers.news ? age(news.dataUpdatedAt) : tt('map.layer_off', 'layer off')}</b></span>
    </>);
  const items = useMemo(() => exampleItems(archive.data?.dates ?? [], archive.data?.scenes ?? []), [archive.data]);
  const ctx = (
    <>
      <div className="seg" role="group" aria-label={tt('map.window', 'Time window')}>{TIME_WINDOWS.map(h => <button key={h} type="button" disabled={!!replay} aria-pressed={hours === h} onClick={() => setHours(h)}>{tt(`map.w_${h}`, WORD[h])}</button>)}</div>
      {items.length > 0 && <PastExamplesMenu items={items} currentKey={replay?.key ?? null} onPick={i => { setReplay(i); setSelected(null); }} />}
      <button type="button" className="tbtn" aria-pressed={events} aria-controls="insp" onClick={() => setEvents(v => !v)}>{tt('map.events', 'Events')} <b>{evs.length}</b></button>
    </>);

  // ---- the reading
  const ids = useRef<string | null>(null);
  const keys = (e: RKey<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('.row')); const at = rows.indexOf(document.activeElement as HTMLElement); if (at < 0) return;
    e.preventDefault(); e.stopPropagation();
    rows[e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
  const back = () => { const id = selected; setSelected(null); ids.current = id; };
  useEffect(() => { if (!selected && ids.current) { const el = document.querySelector<HTMLElement>(`[data-row="${ids.current}"]`); ids.current = null; el?.focus(); } }, [selected]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && selected && !document.querySelector('.pop.open, dialog[open]')) back(); };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  });   // eslint-disable-line react-hooks/exhaustive-deps
  const loading = incidents.isLoading || (layers.dets && dets.isLoading && !replay);
  const mark = (k: string) => k === 'incident' ? <StatusMark status="growing" /> : k === 'fire' ? <StatusMark status="new" /> : k === 'station' ? <StatusMark status="steady" /> : k === 'news' ? <StatusMark status="out" /> : <StatusMark status="new" />;
  const rowOf = (e: Ev) => <Row key={e.id} dataKey={e.id} mark={mark(e.kind)} name={e.title} sub={`${e.sub}${e.unconfirmed ? ` · ${tt('map.not_confirmed', 'not confirmed')}` : ''}`} strong={e.time ? hhmm(e.time) : undefined} right={e.chip} onClick={() => choose(e.id)} />;
  const TITLES: Record<string, string> = { incident: tt('map.g_incident', 'Incidents'), fire: tt('map.g_fire', 'Fires from satellite · not confirmed'), det: replay ? tt('map.g_archive', 'Archived detections') : tt('map.g_det', 'Satellite detections · not confirmed'), station: tt('map.g_station', 'Stations · illustrative'), news: tt('map.g_news', 'Outside alerts · context only') };
  const listBody = (
    <div onKeyDownCapture={keys}>
      {GROUPS.map(g => {
        let rows = evs.filter(e => e.kind === g || (g === 'det' && e.kind === 'archive')); if (!rows.length) return null;
        rows = order === 'newest' ? sortFeed(rows.map(r => ({ ...r, severity: 0 })), 'recent') : [...rows].sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
        const hide = g === 'station' && order === 'kind' ? rows.filter(r => r.chip === 'normal') : [];
        const shown = hide.length ? rows.filter(r => r.chip !== 'normal') : rows;
        return <Block key={g} label={`${TITLES[g]} · ${rows.length}`} className="list">
          {g === 'det' && <Lim>{tt('map.groups_note', 'Groups only sort. Every detection is listed and drawn.')}</Lim>}
          <Rows label={TITLES[g]}>{shown.map(rowOf)}</Rows>
          {hide.length > 0 && <Lim>{tt('map.more_normal', '{{n}} more reporting normally', { n: hide.length })}</Lim>}
        </Block>;
      })}
    </div>);
  const reading = (() => {
    if (loading && !evs.length) return <Skeleton label={tt('map.loading_records', 'Loading map records')} />;
    if (ev) return <EventReading ev={ev} all={evs} onBack={back} onPick={choose} />;
    if (selected) return <><Head eye={tt('map.events', 'Events')} title={tt('map.gone', 'Not available')} back={{ label: tt('map.back_events', 'Back to events'), onClick: back }} /><Block><p>{tt('map.selection_unavailable', 'This record is no longer available in the current results.')}</p></Block></>;
    return (
      <>
        <Head eye={`${chosen ? chosen.name : tt('ops.all_communities', 'All communities')} · ${replay ? replay.date : hours ? `${tt('map.last', 'last')} ${hours} h` : tt('map.since_midnight', 'since 00:00')}`} title={tt('map.events', 'Events')} peek={`${evs.length} ${tt('map.on_map', 'on the map')}`}>
          <div className="seg" role="group" aria-label={tt('map.order', 'Order')} style={{ marginTop: 10 }}>{(['kind', 'newest'] as const).map(o => <button key={o} type="button" aria-pressed={order === o} onClick={() => setOrder(o)}>{o === 'kind' ? tt('map.by_kind', 'By kind') : tt('map.newest', 'Newest')}</button>)}</div>
        </Head>
        {layers.dets && !replay && dets.isError && <Block><p role="status">{tt('map.sat_note', 'Satellite detections did not load at {{t}}. Other sources are shown.', { t: hhmm(new Date().toISOString()) })}</p><div className="acts" style={{ marginTop: 8 }}><Btn onClick={() => void dets.refetch()}>{tt('forecast.try_again', 'Retry')}</Btn></div></Block>}
        {layers.news && news.data?.partial && <Block><Lim>{tt('map.news_partial', 'Some disaster alerts could not be loaded.')}</Lim></Block>}
        {evs.length === 0 ? <Block><p>{tt('map.none_title', 'Nothing in this window')}</p>{!replay && <div className="acts" style={{ marginTop: 8 }}><Btn onClick={() => setHours(24)}>{tt('map.widen_24', 'Widen to 24 h')}</Btn><Btn onClick={() => setHours(72)}>{tt('map.widen_72', 'Widen to 3 days')}</Btn></div>}
          <Lim>{tt('map.not_no_fire', 'Nothing shown does not mean there is no fire: satellites pass a few times a day and cloud hides fires.')}</Lim></Block> : listBody}
        <Advisory>{tt('map.adv', 'Software suggests, people decide. Satellite heat, reports and station readings are prompts for a person; only a person confirms, assigns or sends.')} <Link to="/ops/fires?show=detections" className="underline">{tt('map.satellite_list', 'All satellite detections')}</Link></Advisory>
      </>);
  })();

  const mapKey = { title: tt('map.key_title', 'Map key'), rows: [
    ...(layers.incidents || layers.reports ? [{ mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="5" y="3" width="20" height="10" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" /></svg>, label: tt('map.key_incident_unc', 'Incident, reported'), note: tt('map.not_confirmed', 'not confirmed') },
      { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="5" y="3" width="20" height="10" fill="var(--m-ink)" /></svg>, label: tt('map.key_incident', 'Incident, a person has it'), note: tt('map.key_responding', 'responding') }] : []),
    ...(layers.fires ? [{ mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="3" y="3" width="24" height="10" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" /></svg>, label: tt('map.key_fire', 'Fire from satellite'), note: tt('map.not_confirmed', 'not confirmed') }] : []),
    ...(layers.dets ? [{ mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="10" y="3" width="10" height="10" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" transform="rotate(45 15 8)" /><rect x="12.5" y="5.5" width="5" height="5" fill="var(--unconf)" /></svg>, label: tt('map.key_det_likely', 'Detection, likely group'), note: tt('map.not_confirmed', 'not confirmed') },
      { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="12" y="5" width="6" height="6" fill="none" stroke="var(--unconf)" strokeWidth="1.5" strokeDasharray="1.5 2" transform="rotate(45 15 8)" /></svg>, label: tt('map.key_det_small', 'Known source or outside forest'), note: tt('map.key_small', 'small, drawn') }] : []),
    ...(layers.stations ? [{ mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="10" y="3" width="10" height="10" fill="var(--m-ink)" /></svg>, label: tt('map.key_station', 'Station'), note: tt('map.key_illustrative', 'illustrative') }] : []),
    ...(layers.news ? [{ mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><path d="M15 2 24 14H6Z" fill="none" stroke="var(--m-ink)" strokeWidth="1.5" /></svg>, label: tt('map.key_news', 'Outside alert'), note: tt('map.key_context', 'context only') }] : []),
  ], note: tt('map.key_note', 'Blue and dashed: no person has confirmed it. Stations are illustrative, none deployed. Quality groups only sort; every detection is drawn.') };

  const extra = LAYER_DEFS.map(([id, label, hint]) => ({ id, label: tt(`map.layer_${id}`, label), hint: hint ? tt(`map.layer_${id}_hint`, hint) : undefined, on: layers[id], onChange: (on: boolean) => setLayer(id, on) }));
  return (
    <>
      <ShellSlots ctx={ctx} chips={chips} meta={tt('map.meta', 'Incidents, fires, satellite detections and stations')} loading={!!loading && !evs.length}
        reading={events ? <Sheet open={open} onOpenChange={setOpen} section={section}><Reading contentKey={`${selected ?? 'list'}:${replay?.key ?? ''}`}>{reading}</Reading></Sheet> : undefined} section={section} />
      <a className="skip" href="#insp">{tt('map.skip', 'Skip to the events')}</a>
      <MapView label={tt('map.aria', 'Map of events. The same events are listed in the Events panel.')} className="h-full w-full !border-0" points={points} polygons={polygons} markers={markers} selectedId={selected} onSelect={choose} detailFromZoom={7}
        bounds={mapBounds} fitBoundsKey={`${region || 'all'}:${replay?.key ?? 'live'}:${hours}:${loading && !evs.length ? 'wait' : 'ready'}`} layerItems={GROUND_ITEMS} extraLayers={extra} layersNote={tt('map.layers_note', 'No satellite photo base map: the map is drawn from files on this site and works offline.')}
        mapKey={mapKey} onMapReady={m => setMap(m as unknown as MapInstance)} bannerOn={!online || !!replay} ground={{ screen: 'ops' }} />
      {layers.wind && <WindLayer map={map} grid={windGrid.data} />}
      {!online && !replay && <Banner kind="offline">{tt('map.offline_banner', 'Offline. Showing what was saved. New events will not appear.')}</Banner>}
      {replay && <Banner kind="example" action={<BannerButton onClick={() => { setReplay(null); setSelected(null); }}>{tt('map.back_live', 'Back to live')}</BannerButton>}>{tt('map.past_banner', 'Past day · {{date}} · not live', { date: replay.date })}</Banner>}
    </>
  );
}
