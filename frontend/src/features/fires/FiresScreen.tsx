// The Fires screen (BUILD_SPEC.md phase 9a, 3.1 "Fires (merged with Satellite)"): active fires from satellite passes, and every satellite detection sorted into quality groups.
// Desk: the map, the reading on the right, the ground section under the stage. Phone: the map and the reading as a bottom sheet.
// Everything satellite is "not confirmed" (dashed blue) until a person marks it. Groups only sort: every detection is listed and drawn. No prediction is shown.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ApiError } from '../../app/http';
import { Banner, BannerButton } from '../../ui/ground/Banner';
import { Advisory, Block, Btn, Head, Lim, Reading, Toggle } from '../../ui/ground/Reading';
import { Row, Rows } from '../../ui/ground/Rows';
import { Sheet } from '../../ui/ground/Sheet';
import { ShellSlots } from '../../ui/ground/Shell';
import { Skeleton } from '../../ui/ground/Skeleton';
import { StateReading } from '../../ui/ground/StateCard';
import { Toast, toast } from '../../ui/ground/Toast';
import { stateName } from '../citizen/format';
import { hhmm } from '../forecast/model';
import { boundsOf, type MapPoint, type MapPolygon } from '../map/geojson';
import { MapView, type MapMarker } from '../map/MapView';
import type { GroundKey } from '../map/style';
import { fireTag } from '../map/opsMarks';
import { clusterDetections } from '../ops/hotspotClusters';
import { ScenePasses } from '../ops/ScenePasses';
import { useBoard, useCrew, useDetections, useFire, useMark, type Hotspot } from './api';
import { FireReading } from './FireReading';
import { confirmedByPerson, fireAxis, fireName, firePolygons, fireSub, statusLine, warnText, type Fire, type MarkStatus } from './model';
import { StatusMark, useTt } from './parts';
import { GROUP_ORDER, byGroup, detSymbol, groupCounts, groupHelp, groupName, groupOf, reasonWords, type GroupId } from './satelliteGroups';

const GroundSection = lazy(() => import('../map/GroundSection'));
const LAYER_ITEMS: GroundKey[] = ['names', 'water', 'roads', 'contours', 'cut'];
const WINDOWS: Array<[number, string]> = [[6, '6 h'], [24, '24 h'], [72, '3 days'], [168, '7 days']];
const SAT: Record<string, string> = { VIIRS_SNPP_NRT: 'Suomi NPP', VIIRS_NOAA20_NRT: 'NOAA-20', VIIRS_SNPP_SP: 'Suomi NPP', VIIRS_NOAA20_SP: 'NOAA-20' };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
type FlyMap = { flyTo(o: object): void };
const WORLD: [[number, number], [number, number]] = [[70, 8], [97, 35]];

export function FiresScreen({ initial = null }: { initial?: string | null }) {
  const tt = useTt(); const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const show: 'fires' | 'detections' = params.get('show') === 'detections' ? 'detections' : 'fires';
  const [single, setSingle] = useState(false); const [hours, setHours] = useState(24); const [state, setState] = useState('');
  const [sel, setSel] = useState<string | null>(initial); const [selDet, setSelDet] = useState<number | null>(null);
  const [open, setOpen] = useState(false); const [msg, setMsg] = useState('');
  const [upto, setUpto] = useState<number | null>(null); const [playing, setPlaying] = useState(false);
  const mapRef = useRef<FlyMap | null>(null);
  const board = useBoard(single); const dets = useDetections(hours, show === 'detections'); const crew = useCrew(); const mark = useMark();
  const detail = useFire(sel ?? '');
  const fires = board.data?.items ?? [];
  const f = sel ? (detail.data ?? null) : null;
  const last = f ? f.footprints.length - 1 : 0; const shown = upto === null ? last : Math.min(upto, last);

  const all = dets.data?.items ?? [];
  const states = useMemo(() => [...new Set(all.map(i => i.forest_state).filter((s): s is string => !!s))].sort(), [all]);
  const items = useMemo(() => all.filter(i => !state || i.forest_state === state), [all, state]);
  const counts = useMemo(() => groupCounts(items), [items]);
  const clusters = useMemo(() => clusterDetections(items.filter(i => groupOf(i) === 'likely' || groupOf(i) === 'unconfirmed' || groupOf(i) === 'ungrouped')), [items]);   // known sources never make a cluster
  const selDetection = selDet === null ? null : items.find(i => i.id === selDet) ?? null;

  const status: 'loading' | 'error' | 'ready' = show === 'fires' ? (board.isError ? 'error' : !board.data ? 'loading' : 'ready') : (dets.isError ? 'error' : !dets.data ? 'loading' : 'ready');
  const retry = () => void (show === 'fires' ? board.refetch() : dets.refetch());

  const choose = useCallback((id: string | null) => {
    setSel(id); setSelDet(null); setUpto(null); setPlaying(false); setMsg(''); if (id) setOpen(true);
    const x = id ? fires.find(i => i.id === id) : null;
    if (x) mapRef.current?.flyTo({ center: [x.lon, x.lat], zoom: Math.max(10, 0), duration: reduced() ? 0 : 1000, essential: true });
  }, [fires]);
  const chooseDet = useCallback((id: number | null) => {
    setSelDet(id); setSel(null); if (id !== null) setOpen(true);
    const d = id === null ? null : items.find(i => i.id === id);
    if (d) mapRef.current?.flyTo({ center: [d.longitude, d.latitude], zoom: 11, duration: reduced() ? 0 : 1000, essential: true });
  }, [items]);
  const setShow = (v: 'fires' | 'detections') => { const next = new URLSearchParams(params); if (v === 'detections') next.set('show', 'detections'); else next.delete('show'); setParams(next, { replace: true }); setSel(null); setSelDet(null); };

  useEffect(() => {          // replay: step through the looks, then stop on the newest
    if (!playing) return; if (shown >= last) { setPlaying(false); return; }
    const id = window.setTimeout(() => setUpto(shown + 1), 900); return () => window.clearTimeout(id);
  }, [playing, shown, last]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && (sel || selDet !== null) && !document.querySelector('.pop.open, dialog[open]')) { setSel(null); setSelDet(null); setPlaying(false); } };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [sel, selDet]);

  async function send(x: Fire) { try { const r = await crew.mutateAsync(x.id); void nav(`/ops/incidents/${r.incident_id}`); } catch { /* the failure is shown in the reading */ } }
  async function warn(x: Fire) { const text = warnText(x, tt); try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); setMsg(tt('fires.copied', 'Copied: paste it into WhatsApp or a message')); } } catch { setMsg(tt('fires.share_failed', 'Could not share. Select and copy the text by hand.')); } }
  const doMark = (x: Fire, s: MarkStatus) => mark.mutate({ id: x.id, status: s }, { onSuccess: () => { setMsg(s === 'burning' ? tt('fires.marked_burning', 'Marked as still burning.') : tt('fires.marked_closed', 'Marked. It leaves the board unless the satellite sees it again.')); toast(tt('fires.marked_toast', 'Marked by a person')); } });

  // Map: a tag per fire (dashed blue: not confirmed), each fire's box as its footprint, the chosen fire's real footprints and nearby places.
  const markers = useMemo<MapMarker[]>(() => show !== 'fires' ? [] : fires.map(x => {
    const el = fireTag(fireName(x, tt), fireSub(x, tt), `${tt('fires.eye', 'Fire from satellite')} ${fireName(x, tt)}, ${fireSub(x, tt)}`, () => choose(x.id), x.id === sel, confirmedByPerson(x));
    return { id: `f${x.id}`, lon: x.bbox[0], lat: x.bbox[1], anchor: 'bottom-left' as const, element: el };
  }), [show, fires, sel, choose]);   // eslint-disable-line react-hooks/exhaustive-deps
  const polygons = useMemo<MapPolygon[]>(() => {
    if (show !== 'fires') return [];
    if (f) return firePolygons(f.footprints, shown);
    // shortcut: the board has each fire's box, not its pixels; the footprint of the chosen fire is drawn from the detail.
    return fires.map(x => ({ id: `b${x.id}`, tone: 'foot' as const, ring: [[x.bbox[0], x.bbox[1]], [x.bbox[2], x.bbox[1]], [x.bbox[2], x.bbox[3]], [x.bbox[0], x.bbox[3]]] as Array<[number, number]> }));
  }, [show, fires, f, shown]);
  const points = useMemo<MapPoint[]>(() => show === 'detections'
    ? byGroup(items).map(i => ({ id: `s${i.id}`, lat: i.latitude, lon: i.longitude, symbol: detSymbol(groupOf(i)), ageMinutes: i.age_minutes }))
    : (f?.places ?? []).slice(0, 6).map((p, i) => ({ id: `v-${i}`, lat: p.lat, lon: p.lon, symbol: 'village' as const, label: `${p.name} · ${p.km} km` })), [show, items, f]);
  const bounds = useMemo(() => {
    if (show === 'detections') return boundsOf(items.length ? items.map(i => ({ lat: i.latitude, lon: i.longitude })) : [{ lat: WORLD[0][1], lon: WORLD[0][0] }, { lat: WORLD[1][1], lon: WORLD[1][0] }]);
    if (f) return boundsOf([{ lat: f.bbox[1] - 0.025, lon: f.bbox[0] - 0.025 }, { lat: f.bbox[3] + 0.025, lon: f.bbox[2] + 0.025 }, ...(f.nearest && f.nearest.km <= 3 ? [{ lat: f.nearest.lat, lon: f.nearest.lon }] : [])]);
    return boundsOf(fires.length ? fires.flatMap(x => [{ lat: x.bbox[1], lon: x.bbox[0] }, { lat: x.bbox[3], lon: x.bbox[2] }]) : [{ lat: WORLD[0][1], lon: WORLD[0][0] }, { lat: WORLD[1][1], lon: WORLD[1][0] }]);
  }, [show, items, fires, f]);

  const path = useMemo(() => f ? fireAxis(f.bbox) : selDetection ? ([[selDetection.longitude - 0.06, selDetection.latitude], [selDetection.longitude + 0.06, selDetection.latitude]] as Array<[number, number]>) : null, [f, selDetection]);
  const section = useMemo(() => {
    if (status !== 'ready') return undefined;
    if (!path) return <div className="prof"><div className="prof-h"><b>{tt('forecast.ground_section', 'Ground section')}</b><span className="profS">{tt('fires.section_none', 'Choose a fire to draw its ground section')}</span></div></div>;
    return <Suspense fallback={null}><GroundSection path={path} samples={120} title={f ? tt('fires.section_title', 'Along the fire, through its middle') : tt('fires.section_det', 'West to east through the detection')} marks={[{ type: 'det', km: 0 }]} /></Suspense>;
  }, [status, path]);   // eslint-disable-line react-hooks/exhaustive-deps

  const newest = show === 'detections' ? dets.data?.freshness.fetched_at : fires.map(x => x.last_seen).sort().pop() ?? board.data?.generated_at;
  const chips = newest ? <span className="chip">{tt('fires.satellite', 'Satellite')} <b>{hhmm(newest)}</b></span> : null;
  const counts2 = board.data?.counts;
  const meta = show === 'fires' ? (counts2 ? tt('fires.meta', '{{g}} growing · {{v}} near a village · {{n}} without a task', { g: counts2.growing, v: counts2.near_village, n: counts2.no_task }) : undefined) : (dets.data ? tt('fires.meta_det', '{{n}} detections, not confirmed', { n: items.length }) : undefined);
  const eye = show === 'fires' ? tt('fires.eye_list', 'Fires from satellite · not confirmed') : tt('fires.eye_det', 'Satellite detections · not confirmed');

  const ctx = (
    <>
      <div className="seg" role="group" aria-label={tt('fires.views', 'What to list')}>
        <button type="button" aria-pressed={show === 'fires'} onClick={() => setShow('fires')}>{tt('fires.tab_fires', 'Fires')}</button>
        <button type="button" aria-pressed={show === 'detections'} onClick={() => setShow('detections')}>{tt('fires.tab_det', 'All detections')}</button>
      </div>
      {show === 'detections' && (
        <div className="seg" role="group" aria-label={tt('map.window', 'Time window')}>{WINDOWS.map(([h, label]) => <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(h)}>{tt(`fires.w_${h}`, label)}</button>)}</div>)}
      {show === 'detections' && states.length > 1 && (
        <select className="tbtn" aria-label={tt('forecast.state', 'State')} value={state} onChange={e => { setState(e.target.value); setSelDet(null); }}>
          <option value="">{tt('forecast.all_states', 'All states')}</option>{states.map(s => <option key={s} value={s}>{stateName(s)}</option>)}
        </select>)}
    </>
  );

  const reading = (() => {
    if (status === 'loading') return <Skeleton label={tt('fires.loading', 'Loading the fires')} />;
    if (status === 'error') return <StateReading eye={eye} title={tt('fires.not_loaded', 'Fires not loaded')} lim={tt('fires.not_loaded_lim', 'Nothing is shown in its place. The forecast and the map still work.')} actions={<Btn pri onClick={retry}>{tt('forecast.try_again', 'Try again')}</Btn>}>
      {(show === 'fires' ? board.error : dets.error) instanceof ApiError && ((show === 'fires' ? board.error : dets.error) as ApiError).detail ? ((show === 'fires' ? board.error : dets.error) as ApiError).detail : tt('fires.load_failed', 'The fires could not be loaded.')}</StateReading>;
    if (show === 'detections') {
      if (selDetection) return <DetectionReading d={selDetection} eye={eye} onBack={() => setSelDet(null)} />;
      return (
        <>
          <Head eye={eye} title={tt('fires.det_title', 'Satellite detections')} peek={tt('fires.meta_det', '{{n}} detections, not confirmed', { n: items.length })} />
          <Block>
            <p role="status">{tt('fires.det_count', '{{n}} detections in this window. Nobody has checked them.', { n: items.length })}</p>
            <Lim>{tt('fires.groups_note', 'Groups only sort. Every detection is listed and drawn; the quality check never deletes one.')}</Lim>
            {dets.data?.truncated && <p className="note" style={{ marginTop: 8 }}>{tt('fires.truncated', 'Too many detections to list: showing the newest 5,000. Choose a shorter window.')}</p>}
            {dets.data?.freshness.stale && <p className="note" style={{ marginTop: 8 }}>{tt('fires.stale', 'The satellite feed has not updated recently, so this list may be behind.')}</p>}
          </Block>
          {items.length === 0 && <Block><p>{tt('fires.det_none', 'No detections in this window.')}</p><Lim>{tt('fires.not_no_fire', 'Nothing shown does not mean there is no fire: satellites pass a few times a day and cloud hides fires.')}</Lim></Block>}
          {clusters.length > 0 && (
            <Block label={tt('fires.clusters', 'Clusters, 5 or more detections within about 11 km')} className="list">
              <Rows label={tt('fires.clusters', 'Clusters')}>{clusters.slice(0, 9).map(c => (
                <Row key={c.key} mark={<StatusMark status="new" />} name={`${c.count} ${tt('fires.dets_word', 'detections')}${c.state ? ` · ${c.state}` : ''}`} sub={`${c.lat.toFixed(2)}, ${c.lon.toFixed(2)}`} strong={hhmm(c.latest)} onClick={() => mapRef.current?.flyTo({ center: [c.lon, c.lat], zoom: 10, duration: reduced() ? 0 : 1000, essential: true })} />))}</Rows>
            </Block>)}
          {GROUP_ORDER.filter(g => counts[g] > 0).map(g => (
            <Block key={g} label={`${groupName(g, tt)} · ${counts[g]}`} className="list">
              <Lim>{groupHelp(g, tt)}</Lim>
              <Rows label={groupName(g, tt)}>{items.filter(i => groupOf(i) === g).map(i => (
                <Row key={i.id} dataKey={i.id} mark={<DetMark g={g} />} name={`${tt('fires.detection', 'Detection')} · ${hhmm(i.acq_datetime)}`} sub={`${i.latitude.toFixed(2)}, ${i.longitude.toFixed(2)}${i.forest_state ? ` · ${i.forest_state}` : ''} · ${SAT[i.satellite] ?? i.satellite}`} strong={tt('fires.not_confirmed', 'not confirmed')} onClick={() => chooseDet(i.id)} />))}</Rows>
            </Block>))}
          <Advisory>{tt('fires.adv', 'Software suggests, people decide. Satellite heat is a prompt for a person; only a person confirms, assigns or sends.')}</Advisory>
        </>);
    }
    if (sel) {
      if (detail.isError) return <StateReading eye={eye} title={tt('fires.not_found_title', 'Fire not found')} actions={<Btn onClick={() => choose(null)}>{tt('fires.back', 'All active fires')}</Btn>}>{detail.error instanceof ApiError && detail.error.status === 404 ? tt('fires.not_found', 'This fire was not found. It may be out, or outside your area.') : tt('fires.load_failed', 'The fires could not be loaded.')}</StateReading>;
      if (!f) return <Skeleton label={tt('fires.loading_one', 'Loading the fire')} />;
      return <FireReading f={f} shown={shown} playing={playing} onShow={k => { setPlaying(false); setUpto(k); }} onPlay={() => { if (!playing && shown >= last) setUpto(0); setPlaying(p => !p); }} onBack={() => choose(null)}
        onCrew={() => void send(f)} onWarn={() => void warn(f)} onMark={s => doMark(f, s)} busy={crew.isPending} failed={crew.isError || mark.isError} message={msg} />;
    }
    return (
      <>
        <Head eye={eye} title={tt('fires.title', 'Active fires')} peek={statusLine(board.data!.counts, tt)} />
        <Block>
          <p role="status" aria-live="polite">{statusLine(board.data!.counts, tt)}</p>
          <div style={{ marginTop: 8 }}><Toggle label={tt('fires.show_single', 'Also show fires seen only once')} pressed={single} onChange={setSingle} /></div>
          {!single && board.data!.counts.single > 0 && <Lim>{tt('fires.n_single', '{{n}} fires seen only once are hidden. Most are small and gone within a day.', { n: board.data!.counts.single })} <button type="button" className="underline" onClick={() => setShow('detections')}>{tt('fires.all_det', 'All satellite detections')}</button></Lim>}
        </Block>
        {fires.length === 0 ? <Block><p>{tt('fires.none', 'No active fires right now')}</p><Lim>{tt('fires.none_hint', 'No fire in your area has been seen on more than one satellite pass in the last four days.')} {tt('fires.not_no_fire', 'Nothing shown does not mean there is no fire: satellites pass a few times a day and cloud hides fires.')}</Lim></Block> : (
          <Block label={tt('fires.list_h', 'Fires, those needing a person first')} className="list">
            <Rows label={tt('fires.list', 'Fires')}>{fires.map(x => (
              <Row key={x.id} dataKey={x.id} mark={<StatusMark status={x.status} />} name={fireName(x, tt)} sub={`${fireSub(x, tt)} · ${x.tasked ? tt('fires.tasked_short', 'check open') : tt('fires.no_task_short', 'no check yet')}`}
                strong={x.nearest ? `${x.nearest.km} km` : undefined} right={x.nearest ? x.nearest.name : `${tt('fires.seen', 'seen')} ${hhmm(x.last_seen)}`} onClick={() => choose(x.id)} />))}</Rows>
          </Block>)}
        <Block><Lim>{tt('fires.note', 'Everything here is what the satellite has seen. It does not say where a fire will go or when. A person on the ground decides.')} <Link to="/ops/map" className="underline">{tt('fires.on_map', 'See it on the Map')}</Link></Lim></Block>
        <Advisory>{tt('fires.adv', 'Software suggests, people decide. Satellite heat is a prompt for a person; only a person confirms, assigns or sends.')}</Advisory>
      </>);
  })();

  const mapKey = { title: tt('fires.key_title', 'Satellite · not confirmed'), rows: [
    { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="2" y="3" width="26" height="10" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" /></svg>, label: tt('fires.key_fire', 'Fire from satellite'), note: tt('fires.key_fire_n', 'not confirmed') },
    { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="10" y="3" width="10" height="10" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" transform="rotate(45 15 8)" /></svg>, label: tt('fires.key_det', 'Detection'), note: tt('fires.key_det_n', 'not confirmed') },
    { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="12" y="5" width="6" height="6" fill="none" stroke="var(--unconf)" strokeWidth="1.5" strokeDasharray="1.5 2" transform="rotate(45 15 8)" /></svg>, label: tt('fires.key_small', 'Known source or outside forest'), note: tt('fires.key_small_n', 'small, drawn') },
  ], note: tt('fires.key_note', 'Blue and dashed: no person has confirmed it. Quality groups only sort; every detection is drawn.') };

  return (
    <>
      <ShellSlots ctx={ctx} chips={chips} meta={meta} loading={status === 'loading'}
        reading={<Sheet open={open} onOpenChange={setOpen} section={section}><Reading contentKey={`${show}:${status}:${sel ?? ''}:${selDet ?? ''}`}>{reading}</Reading></Sheet>} section={section} />
      <MapView label={tt('fires.map', 'Fires and satellite detections')} className="h-full w-full !border-0" bounds={bounds} fitBoundsKey={`${show}:${sel ?? ''}:${status}:${show === 'detections' ? hours + state : single}`}
        ground={{ sources: path ? { cutline: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } as never }] } } : {}, screen: 'ops' }}
        layerItems={LAYER_ITEMS} mapKey={mapKey} markers={markers} polygons={polygons} points={points} selectedId={selDet !== null ? `s${selDet}` : null} onSelect={id => { if (id?.startsWith('s')) chooseDet(Number(id.slice(1))); }} bannerOn={status === 'error'}
        onMapReady={m => { mapRef.current = m as unknown as FlyMap; }} />
      {status === 'error' && <Banner kind="error" action={<BannerButton onClick={retry}>{tt('forecast.try_again', 'Try again')}</BannerButton>}><b>{tt('fires.load_failed', 'The fires could not be loaded.')}</b></Banner>}
      <Toast />
    </>
  );
}

function DetMark({ g }: { g: GroupId }) {
  return (
    <svg className="sw" viewBox="0 0 26 16" aria-hidden="true">
      <rect x={g === 'known_source' || g === 'outside_forest' ? 9.5 : 8} y={g === 'known_source' || g === 'outside_forest' ? 4.5 : 3} width={g === 'known_source' || g === 'outside_forest' ? 7 : 10} height={g === 'known_source' || g === 'outside_forest' ? 7 : 10}
        fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray={g === 'known_source' || g === 'outside_forest' ? '1.5 2' : '3 2'} transform="rotate(45 13 8)" />
      {g === 'likely' && <rect x="10.5" y="5.5" width="5" height="5" fill="var(--unconf)" />}
    </svg>
  );
}

/** One satellite detection: the group it was sorted into, why, and a link to see it on the Map. No fire power or score is shown. */
function DetectionReading({ d, eye, onBack }: { d: Hotspot; eye: string; onBack: () => void }) {
  const tt = useTt(); const g = groupOf(d); const why = reasonWords(d.quality_reasons, tt);
  return (
    <>
      <Head eye={`${tt('fires.det_eye', 'Satellite detection')} · ${hhmm(d.acq_datetime)}`} title={`${tt('fires.det_near', 'Detection near')} ${d.latitude.toFixed(2)}, ${d.longitude.toFixed(2)}`} peek={`${groupName(g, tt)} · ${tt('fires.not_confirmed', 'not confirmed')}`} back={{ label: eye, onClick: onBack }}>
        <div className="stat"><span className="chip unc"><b>{tt('fires.not_confirmed', 'not confirmed')}</b></span><span className="chip">{groupName(g, tt)}</span><span className="chip">{SAT[d.satellite] ?? d.satellite}</span></div>
      </Head>
      <Block label={tt('fires.group_h', 'Why it is in this group')}>
        <p>{groupHelp(g, tt)}</p>
        {why.length > 0 && <ul className="lim" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{why.map(r => <li key={r}>{r}</li>)}</ul>}
        <Lim>{tt('fires.groups_note', 'Groups only sort. Every detection is listed and drawn; the quality check never deletes one.')}</Lim>
      </Block>
      <Block><p className="lim">{d.forest_state ? `${tt('fires.state_word', 'State')} ${d.forest_state} · ` : ''}{tt('fires.seen_at', 'Seen')} {new Date(d.acq_datetime).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata' })}</p>
        <p className="lim" style={{ marginTop: 6 }}><Link to={`/ops/map?event=s${d.id}`} className="underline">{tt('fires.open_map', 'Open on the Map')}</Link></p></Block>
      <ScenePasses lat={d.latitude} lon={d.longitude} />
      <Advisory>{tt('fires.adv', 'Software suggests, people decide. Satellite heat is a prompt for a person; only a person confirms, assigns or sends.')}</Advisory>
    </>
  );
}
