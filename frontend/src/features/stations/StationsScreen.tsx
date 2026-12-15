// The Stations screen, one for the control room (/ops/stations) and the range officer (/field/stations) (BUILD_SPEC.md phase 8, 2.22; concept A L1118-1145).
// Lookout stations are ILLUSTRATIVE: none is deployed. A station alert is a prompt for a person to check, never a confirmed event, and nothing here dispatches by itself.
// Desk: the map with a mast per station, the reading on the right, the ground section under the stage. Phone: the map and the reading as a bottom sheet.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../app/http';
import { Banner, BannerButton } from '../../ui/ground/Banner';
import { Advisory, Acts, Block, Btn, Head, Lim, Reading } from '../../ui/ground/Reading';
import { Row, Rows } from '../../ui/ground/Rows';
import { Sheet } from '../../ui/ground/Sheet';
import { ShellSlots } from '../../ui/ground/Shell';
import { Skeleton } from '../../ui/ground/Skeleton';
import { StateReading } from '../../ui/ground/StateCard';
import { Toast, toast } from '../../ui/ground/Toast';
import { ageText } from '../../ui/ladder';
import { stateName } from '../citizen/format';
import { usePosition } from '../field/Position';
import { hhmm } from '../forecast/model';
import { useTt } from '../forecast/tt';
import { boundsOf } from '../map/geojson';
import { mast } from '../map/marks';
import { MapView, type MapMarker } from '../map/MapView';
import { legKm, type LonLat, type SectionMark } from '../map/section';
import type { GroundKey } from '../map/style';
import { Chart } from './Chart';
import { useCreateCheck, useNearby, useStation, useStations, useUnknownNodes } from './api';
import { GROUPS, fixWords, fmt, groupOf, groupStations, maintenance, markOf, peekWords, shortSay, statementWords, type Group, type Station } from './model';
import { Readings, Sounds, StationMark, StatusChip } from './parts';

const GroundSection = lazy(() => import('../map/GroundSection'));
// shortcut: the Stations layer is left out of the popover: its only effect would be to hide the masts, and the masts ARE this screen. Levels are not drawn here.
const LAYER_ITEMS: GroundKey[] = ['names', 'water', 'roads', 'contours', 'cut'];
const GROUP_TITLE: Record<Group, [string, string]> = { check: ['stations.g_check', 'Needs a check'], silent: ['stations.g_silent', 'Silent'], normal: ['stations.g_normal', 'Normal'] };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
type FlyMap = { flyTo(o: object): void };

export type Who = 'ops' | 'field';

export function StationsScreen({ who, initial = null }: { who: Who; initial?: number | null }) {
  const tt = useTt();
  const { position } = usePosition();
  const q = useStations(who === 'field' ? position : undefined);
  const [selected, setSelected] = useState<number | null>(initial);
  const [view, setView] = useState<'stations' | 'network'>('stations');
  const [stateFilter, setStateFilter] = useState('');
  const [open, setOpen] = useState(false);
  const mapRef = useRef<FlyMap | null>(null);
  const all = q.data?.items;
  const states = useMemo(() => [...new Set((all ?? []).map(s => s.state))].sort(), [all]);
  const items = useMemo(() => (all ?? []).filter(s => !stateFilter || s.state === stateFilter), [all, stateFilter]);
  const groups = useMemo(() => groupStations(items), [items]);
  const sel = items.find(s => s.id === selected) ?? null;
  const status: 'loading' | 'error' | 'empty' | 'ready' = q.isError ? 'error' : !q.data ? 'loading' : items.length === 0 ? 'empty' : 'ready';

  const choose = useCallback((id: number | null) => {
    setSelected(id); if (id !== null) setOpen(true);
    const s = id === null ? null : all?.find(x => x.id === id);
    if (s) mapRef.current?.flyTo({ center: [s.longitude, s.latitude], zoom: 12.2, pitch: 55, bearing: -20, duration: reduced() ? 0 : 1400, essential: true });
  }, [all]);
  // a station given in the address (/ops/stations/:id) is shown once the list has arrived
  const arrived = useRef(false);
  useEffect(() => { if (q.data && !arrived.current) { arrived.current = true; if (initial !== null) choose(initial); } }, [q.data, initial, choose]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && selected !== null && !document.querySelector('.pop.open, dialog[open]')) setSelected(null); };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [selected]);

  const markers = useMemo<MapMarker[]>(() => items.map(s => {
    const el = mast(`${s.name} · ${shortSay(s, tt)}`, markOf(s), s.id === selected);
    el.setAttribute('role', 'button'); el.tabIndex = 0; el.setAttribute('aria-label', `Station ${s.name}: ${shortSay(s, tt)}`);
    el.addEventListener('click', e => { e.stopPropagation(); choose(s.id); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(s.id); } });
    return { id: `s${s.id}`, lon: s.longitude, lat: s.latitude, anchor: 'bottom-left' as const, element: el };
  }), [items, selected, choose]);   // eslint-disable-line react-hooks/exhaustive-deps
  const bounds = useMemo(() => boundsOf(items.length ? items.map(s => ({ lat: s.latitude, lon: s.longitude })) : [{ lat: 8, lon: 70 }, { lat: 35, lon: 97 }]), [items]);

  // The ground section runs west to east through the stations of one state; across several states the line would cross land that is not in the scope.
  const path = useMemo<LonLat[] | null>(() => {
    if (items.length < 2 || new Set(items.map(s => s.state)).size !== 1) return null;
    return [...items].sort((a, b) => a.longitude - b.longitude).map(s => [s.longitude, s.latitude] as LonLat);
  }, [items]);
  const section = useMemo(() => {
    if (status !== 'ready') return undefined;
    if (!path) return <div className="prof"><div className="prof-h"><b>{tt('forecast.ground_section', 'Ground section')}</b><span className="profS">{tt('stations.section_none', 'Needs two or more stations in one state')}</span></div></div>;
    const legs: number[] = [0]; for (let i = 1; i < path.length; i++) legs.push(legs[i - 1] + legKm(path[i - 1], path[i]));
    const marks: SectionMark[] = legs.map(km => ({ type: 'flag', km }));
    // shortcut: no forest or level band on this section (the stations screen has no forest data of its own); only the ground line and the stations.
    return <Suspense fallback={null}><GroundSection path={path} samples={160} title={tt('stations.section_title', 'Line through the stations, west to east')} marks={marks} /></Suspense>;
  }, [status, path]);   // eslint-disable-line react-hooks/exhaustive-deps

  const last = (all ?? []).map(s => s.last_heard).filter((x): x is string => !!x).sort().pop();
  const eye = tt('stations.eye', 'Illustrative · none is deployed');
  const retry = () => void q.refetch();

  const reading = (() => {
    if (status === 'loading') return <Skeleton label={tt('stations.loading', 'Loading the stations')} />;
    if (status === 'error') return <StateReading eye={eye} title={tt('stations.not_loaded', 'Stations not loaded')} lim={tt('stations.not_loaded_lim', 'The forecast and satellite detections are separate and still work.')}
      actions={<Btn pri onClick={retry}>{tt('forecast.try_again', 'Try again')}</Btn>}>{tt('stations.load_failed', 'The stations could not be loaded.')}</StateReading>;
    if (status === 'empty') return <StateReading eye={eye} title={tt('stations.none_title', 'Nothing to show')} lim={tt('stations.none_hint', 'An administrator registers a station under People, using the node number printed by its gateway.')}>{stateFilter ? tt('stations.no_match', 'No station is registered in this state.') : tt('stations.none', 'No stations are registered in your area yet.')}</StateReading>;
    if (view === 'network' && who === 'ops') return <NetworkReading items={items} eye={eye} onPick={id => { setView('stations'); choose(id); }} />;
    if (sel) return <StationDetail key={sel.id} s={sel} who={who} eye={eye} onBack={() => setSelected(null)} />;
    return (
      <>
        <Head eye={eye} title={tt('stations.title', 'Lookout stations')} peek={peekWords(items, tt)} />
        {GROUPS.filter(g => groups[g].length).map(g => (
          <Block key={g} label={tt(...GROUP_TITLE[g])} className="list">
            <Rows label={tt(...GROUP_TITLE[g])}>{groups[g].map(s => <StationRow key={s.id} s={s} onPick={() => choose(s.id)} />)}</Rows>
          </Block>))}
        <Advisory>{tt('stations.advisory', 'Readings and sounds are prompts for a person to check. Radio traffic is not authenticated, so a packet is not proof of which station sent it.')}</Advisory>
      </>
    );
  })();

  const ctx = (
    <>
      {who === 'ops' && (
        <div className="seg" role="group" aria-label={tt('stations.views', 'Views')}>
          {(['stations', 'network'] as const).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v === 'stations' ? tt('stations.tab_stations', 'Stations') : tt('stations.tab_network', 'Network')}</button>)}
        </div>)}
      {states.length > 1 && (
        <select className="tbtn" aria-label={tt('forecast.state', 'State')} value={stateFilter} onChange={e => { setStateFilter(e.target.value); setSelected(null); }}>
          <option value="">{tt('forecast.all_states', 'All states')}</option>{states.map(s => <option key={s} value={s}>{stateName(s)}</option>)}
        </select>)}
      {who === 'field' && <LocateTool />}
    </>
  );
  const chips = last ? <span className="chip">{tt('stations.last_packet', 'Last packet')} <b>{hhmm(last)}</b></span> : null;
  const meta = status === 'ready' ? `${items.length} ${items.length === 1 ? tt('stations.one', 'lookout station') : tt('stations.many', 'lookout stations')} · ${tt('stations.illustrative', 'illustrative, none is deployed')}` : undefined;
  const mapKey = { title: tt('stations.key_title', 'Stations · illustrative'), defaultOpen: undefined, rows: [
    { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="10" y="3" width="10" height="10" fill="var(--m-ink)" stroke="var(--c-ink2)" /></svg>, label: tt('stations.key_ok', 'Reporting'), note: tt('stations.key_ok_n', 'normal') },
    { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="10" y="3" width="10" height="10" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" transform="rotate(45 15 8)" /></svg>, label: tt('stations.key_chk', 'Check'), note: tt('stations.key_chk_n', 'a prompt') },
    { mark: <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="10" y="3" width="10" height="10" fill="url(#sp-look)" stroke="var(--m-ink)" /></svg>, label: tt('stations.key_gap', 'Silent'), note: tt('stations.key_gap_n', 'a gap') },
  ] };

  return (
    <>
      <ShellSlots ctx={ctx} chips={chips} meta={meta} loading={status === 'loading'}
        reading={<Sheet open={open} onOpenChange={setOpen} section={section}><Reading contentKey={status === 'ready' ? `${view}${sel ? `s${sel.id}` : ''}` : status}>{reading}</Reading></Sheet>} section={section} />
      <MapView label={tt('stations.map', 'Lookout stations')} className="h-full w-full !border-0" ground={{ sources: path ? { cutline: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } as never }] } } : {}, screen: 'stations' }}
        bounds={bounds} fitBoundsKey={`${status}:${stateFilter}`} fitCamera={{ pitch: 55, bearing: -20 }} layerItems={LAYER_ITEMS} mapKey={mapKey} markers={markers} bannerOn={status === 'error'}
        onMapReady={m => { mapRef.current = m as unknown as FlyMap; }} />
      {status === 'error' && <Banner kind="error" action={<BannerButton onClick={retry}>{tt('forecast.try_again', 'Try again')}</BannerButton>}><b>{tt('stations.load_failed', 'The stations could not be loaded.')}</b></Banner>}
      <Toast />
    </>
  );
}

function LocateTool() {
  const tt = useTt(); const { locate, busy, position } = usePosition();
  return <button type="button" className="tbtn" onClick={locate} disabled={busy}>{busy ? tt('field.locating', 'Locating') : position ? tt('field.update_position', 'Update my position') : tt('field.use_position', 'Show distance from me')}</button>;
}

function StationRow({ s, onPick }: { s: Station; onPick: () => void }) {
  const tt = useTt();
  const g = groupOf(s);
  const near = s.distance_km !== undefined ? ` · ${s.distance_km} km ${s.bearing ?? ''}` : '';
  return <Row dataKey={s.id} mark={<StationMark kind={markOf(s)} />} name={s.name} sub={`${shortSay(s, tt)}${near}`} onClick={onPick}
    strong={g === 'silent' ? tt('stations.silent_word', 'Silent') : s.last_heard ? hhmm(s.last_heard) : tt('stations.never', 'Never heard')}
    right={g === 'silent' ? (s.last_heard ? `${tt('stations.since', 'since')} ${hhmm(s.last_heard)}` : '') : s.last_heard ? tt('stations.last_heard_short', 'last heard') : ''} />;
}

/** One station in the reading: what it says, the ways to turn it into a check, its figures, trend, neighbours and link. */
function StationDetail({ s, who, eye, onBack }: { s: Station; who: Who; eye: string; onBack: () => void }) {
  const tt = useTt();
  const [hours, setHours] = useState(24);
  const q = useStation(s.id, who === 'field' ? 6 : hours);
  const near = useNearby(s.id, who === 'ops');
  const check = useCreateCheck(s.id);
  const [asking, setAsking] = useState(false); const [note, setNote] = useState(''); const [marked, setMarked] = useState(false);
  const g = groupOf(s);
  const series = q.data?.series ?? []; const times = series.map(p => p.t);
  const result = check.data;
  const extra = g === 'check' ? tt('stations.detail_check', 'This is a prompt for a person to check, not a fire.') : g === 'silent' ? tt('stations.detail_gap', 'A silent station is a gap in what is watched, not quiet.') : tt('stations.detail_ok', 'Reporting normally.');
  return (
    <>
      <Head eye={eye} title={s.name} peek={`${shortSay(s, tt)}${s.last_heard ? ` · ${hhmm(s.last_heard)}` : ''}`} back={{ label: tt('stations.back', 'All stations'), onClick: onBack }}>
        <p style={{ marginTop: 8 }}>{statementWords(s, tt)} {extra}</p>
        <p style={{ marginTop: 8 }}><StatusChip s={s} /></p>
      </Head>
      {g !== 'normal' && (
        <Block>
          {result ? <p className="act">{result.created ? tt('stations.check_made', 'Check created.') : tt('stations.check_exists', 'A check for this station is already open.')} <Link className="underline" to={`/ops/incidents/${result.incident_id}`}>#{result.incident_id}</Link></p> : (
            <Acts>
              {who === 'ops' && <Btn pri onClick={() => { setAsking(true); toast(tt('stations.ask_toast', 'A person chooses who goes: the task goes to the officer they pick')); }}>{tt('stations.ask', 'Ask a ranger to check')}</Btn>}
              {/* shortcut: "Mark checked" has no endpoint yet; it only marks this screen, and says so. */}
              <Btn pri={who === 'field'} done={marked} onClick={() => setMarked(true)}>{marked ? tt('stations.marked', 'Marked on this screen only, not saved') : tt('stations.mark', 'Mark checked')}</Btn>
            </Acts>)}
          {asking && !result && (
            <form style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); check.mutate(note); }}>
              <Lim>{tt('stations.check_explain', 'This puts a check from this station in the queue, with the last readings attached. A person must still verify it.')}</Lim>
              <label className="vh" htmlFor="chk-note">{tt('stations.check_note', 'Note (optional)')}</label>
              <textarea id="chk-note" rows={2} maxLength={500} placeholder={tt('stations.check_note', 'Note (optional)')} value={note} onChange={e => setNote(e.target.value)} style={{ marginTop: 8 }} />
              {check.isError && <p className="note" role="alert" style={{ marginTop: 8 }}>{check.error instanceof ApiError ? check.error.detail : tt('stations.check_failed', 'The check could not be created. Try again.')}</p>}
              <div className="acts" style={{ marginTop: 8 }}><Btn pri type="submit">{check.isPending ? tt('stations.creating', 'Creating') : tt('stations.check_confirm', 'Create the check')}</Btn><Btn onClick={() => setAsking(false)}>{tt('common.cancel', 'Cancel')}</Btn></div>
            </form>)}
        </Block>)}
      <Block label={tt('stations.readings', 'Readings')}>
        <Readings s={s} />
        <p className="lim" style={{ marginTop: 8 }}>{s.last_heard ? tt('stations.last_heard_at', 'Last heard {{at}}', { at: new Date(s.last_heard).toLocaleString() }) : tt('stations.never', 'Never heard')}
          {s.distance_km !== undefined ? ` · ${s.distance_km} km ${s.bearing ?? ''} ${tt('stations.from_you', 'from you')}` : ''}</p>
        <p className="lim">{s.heard ? tt('stations.heard_summary', 'Mostly heard: {{cls}} ({{pct}} %, {{n}} sound windows) at {{at}}', { cls: s.heard.class, pct: s.heard.confidence, n: s.heard.windows, at: new Date(s.heard.at).toLocaleTimeString() }) : tt('stations.no_sound', 'Sound: nothing reported in the last 2 hours')}</p>
      </Block>
      <Sounds items={q.data?.sounds ?? []} />
      <Block label={tt('stations.trend', 'Trend')}>
        {who === 'ops' && <div className="seg" role="group" aria-label={tt('map.window', 'Time window')} style={{ marginBottom: 10 }}>{[[24, '24 h'], [168, '7 d']].map(([h, label]) => <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(h as number)}>{label}</button>)}</div>}
        {q.isLoading ? <div className="skel w8" /> : <>
          <Chart label={tt('stations.chart_pm', 'Smoke particles')} unit="µg/m³" times={times} lines={[{ name: 'PM2.5', values: series.map(p => p.pm25) }, { name: 'PM10', values: series.map(p => p.pm10), dash: true }]} />
          <div style={{ height: 12 }} />
          <Chart label={tt('stations.chart_climate', 'Temperature and humidity')} unit="°C · %" times={times} lines={[{ name: tt('stations.temp', 'Temperature'), values: series.map(p => p.temp_c) }, { name: tt('stations.humidity', 'Humidity'), values: series.map(p => p.humidity_pct), dash: true }]} />
        </>}
      </Block>
      {who === 'ops' && (
        <Block label={tt('stations.nearby', 'Near this station')}>
          {near.isLoading && <div className="skel w6" />}
          {near.data && <ul className="lim" style={{ margin: 0, paddingLeft: 18 }}>
            <li>{tt('stations.near_sat', '{{n}} satellite detections within 10 km in the last 24 h', { n: near.data.hotspots.count })}{near.data.hotspots.items.slice(0, 3).map(h => <span key={h.id}> · {h.km} km, {ageText(h.at)}</span>)}</li>
            <li>{tt('stations.near_inc', '{{n}} open reports and checks within 10 km in the last 6 h', { n: near.data.incidents.count })}{near.data.incidents.items.slice(0, 3).map(i => <Link key={i.id} to={`/ops/incidents/${i.id}`} className="underline"> #{i.id}</Link>)}</li>
            <li>{tt('stations.near_st', '{{n}} other stations within 20 km', { n: near.data.stations.count })}{near.data.stations.items.slice(0, 3).map(o => <span key={o.id}> · {o.name} ({o.km} km, PM2.5 {fmt(o.pm25)})</span>)}</li>
          </ul>}
          <p className="lim" style={{ marginTop: 8 }}><Link to="/ops/fires?show=detections" className="underline">{tt('stations.open_sat', 'Open the satellite detections')}</Link> · <Link to="/ops/map" className="underline">{tt('stations.open_map', 'Open the map')}</Link></p>
        </Block>)}
      <Block label={tt('stations.link', 'Link and health')}>
        <dl className="kv">
          <dt>{tt('stations.node_word', 'Node')}</dt><dd>{s.node_id} · {s.latitude.toFixed(4)}, {s.longitude.toFixed(4)}</dd>
          <dt>{tt('stations.signal', 'Signal')}</dt><dd>{fmt(s.rssi, 0, ' dBm')} · SNR {fmt(s.snr, 1)}</dd>
          <dt>{tt('stations.hops', 'Hops')}</dt><dd>{fmt(s.hops)}</dd>
          <dt>{tt('stations.battery', 'Battery')}</dt><dd>{s.battery_mv === null ? tt('stations.not_sent', 'not reported') : `${s.battery_mv} mV`}</dd>
          <dt>{tt('stations.interval_word', 'Reports every')}</dt><dd>{s.expected_interval_s} s</dd>
        </dl>
        {who === 'field' && <p className="lim" style={{ marginTop: 10 }}><a className="underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`}>{tt('stations.directions', 'Directions to this station')}</a> ({tt('stations.opens_new', 'opens in a new tab')})</p>}
      </Block>
      <Advisory>{tt('stations.advisory', 'Readings and sounds are prompts for a person to check. Radio traffic is not authenticated, so a packet is not proof of which station sent it.')}</Advisory>
    </>
  );
}

/** What a technician should look at: silent, low battery, weak link or off its registered spot; and nodes heard but not registered. */
function NetworkReading({ items, eye, onPick }: { items: Station[]; eye: string; onPick: (id: number) => void }) {
  const tt = useTt();
  const unknown = useUnknownNodes(true);
  const fixes = useMemo(() => [...items].map(x => ({ s: x, fix: maintenance(x as Station & { reported?: { offset_km: number } | null }) })).filter(x => x.fix.length), [items]);
  return (
    <>
      <Head eye={eye} title={tt('stations.tab_network', 'Network')} peek={tt('stations.net_peek', '{{n}} to visit', { n: fixes.length })} />
      <Block label={tt('stations.net_visit', 'To visit')}>
        <Lim>{tt('stations.network_note', 'What a technician should look at: stations that are silent, low on battery, on a weak radio link, or not where they are registered.')}</Lim>
        {fixes.length === 0 ? <p style={{ marginTop: 8 }}>{tt('stations.network_ok', 'Nothing needs a visit right now.')}</p> : (
          <div style={{ marginTop: 8 }}><Rows label={tt('stations.net_visit', 'To visit')}>{fixes.map(({ s, fix }) => (
            <Row key={s.id} dataKey={s.id} mark={<StationMark kind={markOf(s)} />} name={s.name} onClick={() => onPick(s.id)}
              sub={`${fix.map(f => fixWords(f, tt)).join(' · ')}${s.battery_mv !== null ? ` · ${s.battery_mv} mV` : ''}${s.rssi !== null ? ` · ${s.rssi} dBm` : ''}`} strong={`${stateName(s.state)}`} right={tt('stations.node', 'node {{n}}', { n: s.node_id })} />))}</Rows></div>)}
      </Block>
      {(unknown.data?.items.length ?? 0) > 0 && (
        <Block label={tt('stations.unknown', 'Heard but not registered')}>
          <ul className="lim" style={{ margin: 0, paddingLeft: 18 }}>{unknown.data!.items.map(u => <li key={u.node_id}>{tt('stations.node', 'node {{n}}', { n: u.node_id })} · {tt('stations.unknown_heard', 'heard {{n}} times', { n: u.heard })}{u.reported_lat !== null ? ` · ${u.reported_lat?.toFixed(3)}, ${u.reported_lon?.toFixed(3)}` : ''}</li>)}</ul>
        </Block>)}
      <Advisory>{tt('stations.advisory', 'Readings and sounds are prompts for a person to check. Radio traffic is not authenticated, so a packet is not proof of which station sent it.')}</Advisory>
    </>
  );
}

