// Around me (BUILD_SPEC.md phase 6, concept A L1067-1115): the map, a ring round the person with a sight line to what they look at, a bearing card, rows nearest first.
// One screen for the range officer's phone (/field/tasks, /field/tasks/:id) and the control-room desk (/ops/around). The desk has no position source for an office yet
// (BUILD_SPEC risks), so it shows the same things without bearings. A bearing is a straight line, not a route. Spread outlines are never drawn here.
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api } from '../../app/http';
import { useSession } from '../../app/session';
import { Acts, Advisory, Block, Btn, Head, Lim, RecordBtn } from '../../ui/ground/Reading';
import { Reading } from '../../ui/ground/Reading';
import { Row, Rows } from '../../ui/ground/Rows';
import { Sheet } from '../../ui/ground/Sheet';
import { Icon } from '../../ui/ground/icons';
import { Swatch } from '../../ui/ground/Level';
import { ShellSlots, usePhone } from '../../ui/ground/Shell';
import { Skeleton } from '../../ui/ground/Skeleton';
import { Toast } from '../../ui/ground/Toast';
import { useBoard, useMark } from '../fires/api';
import { NearbyAlerts } from '../ops/NearbyAlerts';
import { fireName } from '../fires/model';
import { useDates, useForecast, useForestShapes } from '../forecast/api';
import { dayChoices, defaultDay, hhmm, shortDate, type Forecast } from '../forecast/model';
import { useTt } from '../forecast/tt';
import { areaFeatures, boundsOf, forestAt, forestByArea, wordFeatures, type GroundArea, type MapPoint } from '../map/geojson';
import { aimRing, detection, me as meMark, mast, ring } from '../map/marks';
import { MapView, type GroundData, type MapMarker } from '../map/MapView';
import { elevationAt } from '../map/elevation';
import { legKm, makeLatest, sampleSection, type LonLat, type SectionMark, type SectionPoint, type Skin } from '../map/section';
import type { GroundKey, ViewMode } from '../map/style';
import { useStations } from '../stations/api';
import { statementWords, type Station } from '../stations/model';
import { LEVEL_WORD } from '../../ui/ground/Level';
import { BearingArrow, BearingCard, KindMark, bearingLine } from './Bearing';
import { isInIt, lookItems, mostUrgent, nearestFirst, type AroundItem, type Near } from './around';
import { TaskReading, STATUS_WORDS } from './TaskReading';
import { climb as climbOf, destination, fmtKm, point8 } from './geo';
import { usePosition } from './Position';
import { useTasks } from './useTasks';

const GroundSection = lazy(() => import('../map/GroundSection'));
const LAYER_ITEMS: GroundKey[] = ['levels', 'names', 'water', 'roads', 'contours', 'cut'];   // shortcut: the Stations switch is left out; station masts here are prompts to check and always shown
const INDIA = [{ lat: 8, lon: 70 }, { lat: 35, lon: 97 }];
const EMPTY = { type: 'FeatureCollection' as const, features: [] };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const lookSquare = (l: { lat: number; lon: number }) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon', coordinates: [[[l.lon - 0.05, l.lat - 0.05], [l.lon + 0.05, l.lat - 0.05], [l.lon + 0.05, l.lat + 0.05], [l.lon - 0.05, l.lat + 0.05], [l.lon - 0.05, l.lat - 0.05]]] } });
const demHeights = (lon: number, lat: number) => elevationAt(lon, lat, 12);
const clock = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

type Wind = { wind_speed_ms: number; wind_dir_deg: number; valid_time: string; freshness: { age_seconds: number; stale: boolean | null } };
type Signal = { id: number; latitude: number; longitude: number; age_minutes: number };
/** What a target says about itself in the reading: eyebrow, one limit line, and its two actions (phone only). */
type Info = { eye: string; line: string; acts: [string, string] | null };

export function AroundPage() {
  const tt = useTt();
  const phone = usePhone();
  const navigate = useNavigate();
  const { id } = useParams();
  const { role } = useSession();
  const desk = role === 'control_room';
  const { position, locate, busy, problem } = usePosition();
  const me = useMemo(() => (position ? { lat: position.lat, lon: position.lon } : null), [position?.lat, position?.lon]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tasksQ = useTasks(!desk);
  const fires = useBoard(false);
  const mark = useMark();
  const [markedKey, setMarkedKey] = useState<string | null>(null);
  const stations = useStations(me);
  const dates = useDates('live');
  const day = useMemo(() => { const c = dayChoices(dates.data?.mode === 'live' ? dates.data.dates : []); return c.find(x => x.key === defaultDay(c)); }, [dates.data]);
  const forecastQ = useForecast(day?.issued ? day.date : null, 'live');
  const forecast: Forecast | null = forecastQ.data?.mode === 'live' ? forecastQ.data : null;
  const cells = useForestShapes().data;
  const [pick, setPick] = useState<string | null>(null);
  const [done, setDone] = useState('');
  const [view, setView] = useState<ViewMode>('2d');
  const [open, setOpen] = useState(false);
  const [mapUp, setMapUp] = useState(false);
  const mapRef = useRef<{ flyTo(o: object): void } | null>(null);

  // ---- everything there is to look at ----
  const tasks = tasksQ.data ?? [];
  const taskKey = (n: number) => `task-${n}`;
  const taskItems = useMemo<AroundItem[]>(() => tasks.filter(x => x.latitude !== null && x.longitude !== null).map(x => ({
    key: taskKey(x.assignment_id), kind: 'task', title: tt('field.incident', 'Incident {{id}}', { id: x.incident_id }), sub: `${STATUS_WORDS[x.status].toLowerCase()} · ${x.source} · ${x.size}`, lat: x.latitude!, lon: x.longitude!, to: `/field/tasks/${x.assignment_id}`,
  })), [tasks]);   // eslint-disable-line react-hooks/exhaustive-deps
  const info = useMemo(() => new Map<string, Info>(), []);
  const heat = useMemo<AroundItem[]>(() => (fires.data?.items ?? []).map(f => {
    const key = `fire-${f.id}`, near = fireName(f, tt);
    info.set(key, { eye: `Not confirmed by a person · ${near}`, line: `Not confirmed by a person. ${f.n_det} detection${f.n_det === 1 ? '' : 's'} from ${f.n_passes} overpass${f.n_passes === 1 ? '' : 'es'}.`, acts: ['Go and check', 'Seen it, no fire'] });
    return { key, kind: 'fire' as const, title: `Satellite heat, ${hhmm(f.last_seen)}`, short: `Satellite heat ${near}`, sub: 'satellite heat, not confirmed', lat: f.lat, lon: f.lon, to: '/field/tasks' };
  }), [fires.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const looks = useMemo<AroundItem[]>(() => lookItems(forecast?.areas ?? []).map(l => {
    info.set(l.key, { eye: `Place to look, forecast of ${shortDate(forecast!.date).replace(/^\w+, /, '')}`, line: `${l.sub ? `${l.sub}. ` : ''}A place to look ${day?.key === 'tomorrow' ? 'tomorrow' : 'today'}: the forecast names this 11 km square, not a spot inside it.`, acts: ['Walk here', 'Checked, no fire'] });
    return { ...l, sub: 'place to look' };
  }), [forecast, day]);   // eslint-disable-line react-hooks/exhaustive-deps
  const posts = useMemo<Array<AroundItem & { state: 'gap' | 'chk' }>>(() => (stations.data?.items ?? []).filter((s: Station) => s.statement?.tone === 'check' || s.statement?.tone === 'gap').map((s: Station) => {
    const key = `station-${s.id}`, say = statementWords(s, tt), gap = s.statement!.tone === 'gap';
    info.set(key, { eye: 'Station, illustrative', line: gap ? 'A silent station is a gap in what is watched, not quiet.' : 'Its particle sensor reads smoky air. A prompt to check, not a fire.', acts: ['Go and check', 'Seen it'] });
    return { key, kind: 'station' as const, title: `${s.name}: ${say.toLowerCase()}`, short: s.name, sub: say.toLowerCase(), lat: s.latitude, lon: s.longitude, to: '/field/tasks', state: gap ? 'gap' as const : 'chk' as const };
  }), [stations.data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const everything = useMemo(() => [...taskItems, ...heat, ...looks, ...posts], [taskItems, heat, looks, posts]);
  const waiting = useMemo(() => taskItems.filter(i => tasks.find(x => taskKey(x.assignment_id) === i.key)?.status === 'assigned'), [taskItems, tasks]);
  const top = useMemo(() => mostUrgent(waiting, everything.filter(i => !waiting.includes(i)), me), [waiting, everything, me]);
  const rows = useMemo(() => nearestFirst(everything, me), [everything, me]);

  // ---- what is chosen: the URL names a task; otherwise the person's tap, else the most urgent one without a tap ----
  const urlKey = id ? taskKey(Number(id)) : null;
  const selKey = urlKey ?? pick ?? top?.key ?? null;
  const selRow: Near | null = rows.find(r => r.key === selKey) ?? null;
  const urlTask = id ? tasks.find(x => x.assignment_id === Number(id)) ?? null : null;
  const choose = useCallback((key: string) => {
    setDone('');
    if (key.startsWith('task-')) { setPick(null); navigate(`/field/tasks/${key.slice(5)}`); return; }
    setPick(key); if (id) navigate('/field/tasks');
    if (phone) setOpen(false);
  }, [navigate, id, phone]);

  // ---- wind and satellite signals near the chosen place ----
  const wind = useQuery({ queryKey: ['field-wind', selRow?.lat.toFixed(2), selRow?.lon.toFixed(2)], enabled: !!selRow, retry: false, queryFn: () => api<Wind>(`/api/weather/context?lat=${selRow!.lat}&lon=${selRow!.lon}`) });
  const signals = useQuery({ queryKey: ['field-signals', urlTask?.assignment_id], enabled: !!urlTask && urlTask.latitude !== null, retry: false, queryFn: () => api<{ items: Signal[]; radius_km: number }>(`/api/hotspots/near-task/${urlTask!.assignment_id}?radius_km=10`) });
  const signalsLine = signals.data ? (signals.data.items.length ? `${signals.data.items.length} satellite signals within ${signals.data.radius_km} km. They are not confirmed.` : `No satellite signals within ${signals.data.radius_km} km. This does not mean there is no fire.`) : undefined;
  const windLine = wind.data ? `Wind now: ${point8(wind.data.wind_dir_deg)}, ${wind.data.wind_speed_ms.toFixed(1)} m/s, ${Math.max(0, Math.round(wind.data.freshness.age_seconds / 60))} min ago${wind.data.freshness.stale ? ' · stale' : ''}` : null;

  // ---- the ground: forecast levels under everything, the squares to look at, the line from you to it ----
  const gAreas = useMemo<GroundArea[]>(() => (forecast?.areas ?? []).map(a => ({ id: a.id, bbox: a.bbox, level: a.level, name: a.name, reliable: a.reliable })), [forecast]);
  const path = useMemo<LonLat[] | null>(() => (me && selRow ? [[me.lon, me.lat], [selRow.lon, selRow.lat]] : null), [me, selRow?.lat, selRow?.lon]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ground = useMemo<GroundData>(() => {
    const sources: GroundData['sources'] = { forest: cells ? forestByArea(cells, gAreas) : EMPTY };
    if (forecast) { sources.areas = areaFeatures(gAreas); sources.words = wordFeatures(gAreas.filter(a => a.level !== 'none'), l => LEVEL_WORD[l as keyof typeof LEVEL_WORD]); }
    if (looks.length) sources.look = { type: 'FeatureCollection', features: looks.map(lookSquare) };
    if (path) sources.cutline = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }] };
    return { sources, screen: 'around', levelsReady: forecast !== null };
  }, [cells, gAreas, forecast, looks, path]);
  const bounds = useMemo(() => (me ? null : boundsOf(everything.length ? everything : INDIA)), [me, everything]);

  // climb along the line from you to it (the strip draws the same samples when it is open)
  const [climbed, setClimbed] = useState<{ key: string; up: number; down: number } | null>(null);
  const latest = useRef(makeLatest());
  const pathKey = path ? JSON.stringify(path) : '';
  useEffect(() => {
    if (!path) return;
    const token = latest.current.next();
    void sampleSection(path, 120, demHeights, () => latest.current.isCurrent(token)).then(sec => { if (sec) setClimbed({ key: pathKey, ...climbOf(sec.pts) }); });
    return () => { latest.current.next(); };
  }, [pathKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const climb = climbed && climbed.key === pathKey ? { up: climbed.up, down: climbed.down } : null;

  // ---- the map: the person, the ring, heat, stations; the camera goes between you and the target ----
  const ringEl = useMemo(() => ring(), []);
  const meEl = useMemo(() => meMark(), []);
  const markers = useMemo<MapMarker[]>(() => {
    const out: MapMarker[] = [];
    if (me) out.push({ id: 'ring', lon: me.lon, lat: me.lat, element: ringEl, flat: true }, { id: 'me', lon: me.lon, lat: me.lat, element: meEl });
    for (const h of heat) { const el = detection(); el.title = 'Satellite heat, not confirmed'; el.addEventListener('click', () => choose(h.key)); out.push({ id: h.key, lon: h.lon, lat: h.lat, element: el }); }
    for (const p of posts) { const el = mast(`${p.short ?? p.title} · ${p.state === 'gap' ? 'silent' : 'to check'}`, p.state, p.key === selKey); el.addEventListener('click', () => choose(p.key)); out.push({ id: p.key, lon: p.lon, lat: p.lat, element: el, anchor: 'bottom' }); }
    return out;
  }, [me, heat, posts, selKey, choose, ringEl, meEl]);
  const points = useMemo<MapPoint[]>(() => {
    const out: MapPoint[] = taskItems.map(i => ({ id: i.key, lat: i.lat, lon: i.lon, symbol: 'task' as const, label: i.title }));
    for (const s of signals.data?.items ?? []) out.push({ id: `signal-${s.id}`, lat: s.latitude, lon: s.longitude, symbol: 'signal', ageMinutes: s.age_minutes });
    return out;
  }, [taskItems, signals.data]);

  useEffect(() => { if (selRow?.deg != null) aimRing(ringEl, selRow.deg, reduced()); }, [selRow?.deg, ringEl, me]);
  useEffect(() => {
    const m = mapRef.current; if (!mapUp || !m || !me) return;
    if (!selRow || selRow.km === null || selRow.deg === null) { m.flyTo({ center: [me.lon, me.lat], zoom: 11, pitch: 0, bearing: 0, duration: reduced() ? 0 : 1000, essential: true }); return; }
    const mid = destination(me, selRow.deg, Math.min(selRow.km * 0.45, 2.5));
    m.flyTo({ center: [mid.lon, mid.lat], zoom: selRow.km > 6 ? 11 : 12.4, pitch: view === '3d' ? 62 : 0, bearing: view === '3d' ? selRow.deg : 0, duration: reduced() ? 0 : 1600, essential: true });
  }, [mapUp, selKey, me?.lat, me?.lon, view]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the strip: from you to it ----
  const section = useMemo(() => {
    if (!path || !selRow) return <div className="prof"><div className="prof-h"><b>{tt('around.section', 'Ground section')}</b><span className="profS">{desk ? tt('around.section_desk', 'Bearings and sections appear on a phone, from the position taken when you tap Locate') : tt('around.section_locate', 'Tap Locate to draw the ground from you to it')}</span></div></div>;
    const skinAt = (p: SectionPoint): Skin | null => (cells && forestAt(cells, p.lon, p.lat) !== null ? { fill: 'sp-none', h: 6 } : null);
    const marks: SectionMark[] = [{ type: 'you', km: 0 }, selRow.kind === 'fire' ? { type: 'det', km: legKm(path[0], path[1]) } : { type: 'flag', km: legKm(path[0], path[1]) }];
    return <Suspense fallback={null}><GroundSection path={path} samples={120} title={tt('around.section_title', 'From you to it')} skinAt={skinAt} marks={marks} /></Suspense>;
  }, [path, selRow?.kind, cells, desk]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the reading ----
  const locateHint = desk ? 'Bearings appear on a phone, from your position when you tap Locate.' : 'Tap Locate to measure from where you are.';
  const loading = !desk && tasksQ.isLoading;
  const first = selRow;
  const list = (
    <Block label={me ? 'Around you, nearest first' : 'Around you'} className="list">
      {!me && <Lim>{locateHint}</Lim>}
      {rows.length === 0 ? <Lim>Nothing to look at right now. A quiet list is not the same as no fire.</Lim> : (
        <Rows label="Around you">
          {rows.slice(0, 12).map(r => {
            const inIt = isInIt(r);
            return <Row key={r.key} current={r.key === selKey} onClick={() => choose(r.key)}
              mark={<KindMark kind={inIt ? 'you' : r.kind === 'fire' ? 'det' : r.kind === 'station' ? 'stn' : r.kind === 'task' ? 'task' : 'look'} />}
              name={r.short ?? r.title} sub={r.sub} strong={r.km === null ? undefined : inIt ? 'You are in it' : fmtKm(r.km)}
              right={r.km !== null && r.deg !== null && !inIt ? <>{point8(r.deg)} <BearingArrow deg={r.deg} size={16} /></> : undefined} />;
          })}
        </Rows>)}
    </Block>);
  const alerts = desk ? null : <Block><NearbyAlerts me={me} /></Block>;   // the nearest official disaster alerts for an officer, from the same feed the citizen screen uses
  const advisory = <Advisory>{desk ? 'Spread outlines are never shown here.' : 'Position from this phone, taken when you tap Locate. Spread outlines are never shown here.'}</Advisory>;

  let body;
  if (done) {
    body = <><Head eye="Task" title="Task finished" /><Block><p>{done}</p><div style={{ marginTop: 12 }}><Acts><Btn pri onClick={() => { setDone(''); navigate('/field/tasks'); }}>Back to Around me</Btn></Acts></div></Block>{list}{alerts}{advisory}</>;
  } else if (loading) {
    body = <Skeleton label="Loading what is around you" />;
  } else if (id && !urlTask) {
    body = <><Head eye="Task" title="Not in your list"><p className="lim" style={{ marginTop: 8 }}>{tt('field.task_gone', 'This task is not in your list any more. It may be finished, declined, or reassigned.')}</p></Head>{list}{advisory}</>;
  } else if (urlTask) {
    body = <><TaskReading task={urlTask} row={selRow} climb={climb} locateHint={locateHint} signalsLine={signalsLine} onFinished={setDone} />{windLine && <Block><Lim>{windLine}</Lim></Block>}{list}{alerts}{advisory}</>;
  } else if (first) {
    const about = info.get(first.key) ?? { eye: '', line: '', acts: null };
    body = (
      <>
        <Head eye={about.eye} title={first.title} peek={first.km !== null && first.deg !== null ? `${bearingLine(first.km, first.deg)}${climb ? ` · climb ${climb.up} m` : ''}` : first.sub}>
          {first.km !== null && first.deg !== null ? <BearingCard km={first.km} deg={first.deg} climb={climb ?? undefined} /> : <p className="lim" style={{ marginTop: 12 }}>{locateHint}</p>}
        </Head>
        <Block>
          <Lim>{about.line}</Lim>
          {windLine && <Lim>{windLine}</Lim>}
          {!desk && about.acts && (
            <div className="acts" style={{ marginTop: 12 }}>
              <a className="btn pri" href={`geo:${first.lat},${first.lon}?q=${first.lat},${first.lon}`}>{about.acts[0]}</a>
              {/* shortcut: no endpoint takes "seen it, no fire" for a satellite heat, a station or a place to look; this is a note for this visit only and says so. Use Record to tell the Control Room. */}
              <RecordBtn key={first.key} idle={about.acts[1]} done="Noted here only. Use Record to tell the Control Room" />
              {/* The officer's closing mark for a satellite heat: the same /api/fires/{id}/mark the Fires screen uses (restored from the pre-redesign Fires near me page). */}
              {first.kind === 'fire' && markedKey !== first.key && <button type="button" className="btn" disabled={mark.isPending} onClick={() => mark.mutate({ id: first.key.replace(/^fire-/, ''), status: 'not_forest_fire' }, { onSuccess: () => setMarkedKey(first.key) })}>Not a forest fire</button>}
            </div>)}
          {!desk && first.kind === 'fire' && markedKey === first.key && <p role="status" className="lim" style={{ marginTop: 8 }}>Marked as not a forest fire. It leaves the list unless the satellite sees it again.</p>}
          {!desk && mark.isError && <p role="alert" className="note" style={{ marginTop: 8 }}>That did not work. Try again.</p>}
        </Block>
        {list}{alerts}{advisory}
      </>);
  } else {
    body = <><Head eye="Around you" title="Nothing to look at"><p className="lim" style={{ marginTop: 8 }}>No task, satellite heat, station to check or place to look is known right now. A quiet list is not the same as no fire.</p>{!me && !desk && <p className="lim">{locateHint}</p>}</Head>{alerts}{advisory}</>;
  }

  const ctx = desk ? null : (
    <button type="button" className="tbtn" onClick={locate} aria-busy={busy}><Icon name="around" size={16} />Locate</button>
  );
  const meta = desk ? 'Forecast looks and satellite heat, without bearings' : position ? `From your position, taken ${clock(position.at)}` : problem || 'Tap Locate to measure from where you are';
  const chips = position ? <span className="chip">Position <b>{clock(position.at)}</b></span> : null;
  const mapKey = {
    title: 'Around you',
    rows: [
      { mark: <Swatch kind="look" />, label: 'Place to look', note: '11 km square' },
      { mark: <KindMark kind="det" />, label: 'Satellite heat', note: 'not confirmed' },
      { mark: <KindMark kind="stn" />, label: 'Station', note: 'illustrative' },
      ...(me ? [{ mark: <KindMark kind="you" />, label: 'You', note: position ? clock(position.at) : '' }] : []),
    ],
    defaultOpen: !phone,
  };

  return (
    <>
      <ShellSlots ctx={ctx} chips={chips} meta={meta} loading={loading} cls="scr-around"
        reading={<Sheet open={open} onOpenChange={setOpen} peek="tall" section={phone ? section : undefined}><Reading contentKey={`${selKey ?? 'none'}${done ? '-done' : ''}`}>{body}</Reading></Sheet>} section={section} />
      <MapView label="Map around you" className="h-full w-full !border-0" ground={ground} points={points} bounds={bounds} fitBoundsKey={`${everything.length}:${me ? 'me' : 'all'}`}
        layerItems={LAYER_ITEMS} mapKey={mapKey} markers={markers} selectedId={selKey} onSelect={key => { if (key) choose(key); }}
        defaultView={phone ? "2d" : "3d"} onViewChange={setView} onMapReady={m => { mapRef.current = m as unknown as typeof mapRef.current; setMapUp(true); }} />
      <Toast />
    </>
  );
}
