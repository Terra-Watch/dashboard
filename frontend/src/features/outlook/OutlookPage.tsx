// The Spread outlook screen (BUILD_SPEC.md phase 7, concept A L1039-1065): one fire, the three ranked bands drawn at once as dot stipple on the natural map,
// the reading on the right, the ground section along the main direction. It is a ranking, never a time or a chance. A live run (mode "live") shows fires burning now;
// the archived examples stay one press away and are always marked REPLAY.
// Control room only: there is no route to it for a range officer (a drawn edge can be read as safe ground).
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api, ApiError } from '../../app/http';
import { Banner } from '../../ui/ground/Banner';
import { Swatch } from '../../ui/ground/Level';
import { Advisory, Block, Btn, Head, Lim, Note, Reading, Toggle } from '../../ui/ground/Reading';
import { Sheet } from '../../ui/ground/Sheet';
import { ShellSlots, usePhone } from '../../ui/ground/Shell';
import { Skeleton } from '../../ui/ground/Skeleton';
import { StateReading } from '../../ui/ground/StateCard';
import { pointWords } from '../field/geo';
import { MapView, type GroundData, type MapMarker } from '../map/MapView';
import { cutEnd } from '../map/marks';
import { legKm, type LonLat, type SectionMark, type SectionPoint, type Skin } from '../map/section';
import type { GroundKey, ViewMode } from '../map/style';
import { useTt } from '../forecast/tt';
import { BAND_ORDER, bandAt, bandWords, burnedAt, checkLine, destination, fireTitle, isStale, type Run, type RunGeo } from '../firespread/model';

const GroundSection = lazy(() => import('../map/GroundSection'));
const LAYER_ITEMS: GroundKey[] = ['water', 'roads', 'contours', 'cut'];   // Forecast levels, Level words and Stations are not drawn on this screen
const GROUND = { tree: 'forest', shrub: 'scrub', grass: 'grassland', crop: 'farmland' } as const;
const COVER = { tree: 'tree', shrub: 'shrub', grass: 'grass', crop: 'crop' } as const;
const ADVISORY = 'Terrain: Terrain Tiles, AWS Open Data (SRTM). Map: © OpenStreetMap contributors, Protomaps.';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const stamp = (iso: string) => new Date(iso.replace(' ', 'T'));
const dayTime = (iso: string) => { const d = stamp(iso); return `${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}`; };
const hhmm = (iso: string) => stamp(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const dayOnly = (iso: string) => stamp(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function OutlookPage() {
  const tt = useTt();
  const phone = usePhone();
  const [event, setEvent] = useState<string | null>(null);
  const [showBurned, setShowBurned] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('3d');
  const [map, setMap] = useState<{ flyTo(o: object): void } | null>(null);
  const [examples, setExamples] = useState(false);
  const run = useQuery({ queryKey: ['fire-spread', 'latest', examples], retry: false, refetchInterval: 10 * 60_000, queryFn: () => api<Run>(`/api/fire-spread/runs/latest${examples ? '?mode=replay' : ''}`) });
  const fires = useMemo(() => run.data?.fires ?? [], [run.data]);   // shortcut: the run's own order (the Karnataka example first), not sorted by detections
  const fire = fires.find(f => f.event === event) ?? fires[0];
  const base = run.data && fire ? `/api/fire-spread/${run.data.run}/${fire.event}` : null;
  /** Current runs carry one outlook (the next one to two days), stored under 48. */
  const hours = Math.max(0, ...Object.keys(fire?.horizons ?? {}).map(Number).filter(Number.isFinite)) || 48;
  const horizon = fire?.horizons?.[String(hours)];
  const replay = run.data?.mode === 'replay';
  const live = run.data?.mode === 'live';
  const stale = live && isStale(run.data!.at);
  const showExamples = (on: boolean) => { setExamples(on); setEvent(null); setShowBurned(false); };

  const bands = useQuery({ queryKey: ['outlook', base, hours], enabled: !!base, retry: false, queryFn: () => api<RunGeo>(`${base}/${hours}`) });
  const start = useQuery({ queryKey: ['outlook', base, 'pixels'], enabled: !!base, retry: false, queryFn: () => api<RunGeo>(`${base}/pixels`) });
  const burned = useQuery({ queryKey: ['outlook', base, hours, 'burned'], enabled: !!base && showBurned && !!horizon?.burned_file, retry: false, queryFn: () => api<RunGeo>(`${base}/burned/${hours}`) });
  const places = useQuery({ queryKey: ['outlook', base, hours, 'places'], enabled: !!base && !!horizon?.places_file, retry: false, queryFn: () => api<RunGeo>(`${base}/layer/places/${hours}`) });
  const roads = useQuery({ queryKey: ['outlook', base, hours, 'roads'], enabled: !!base && !!horizon?.roads_file, retry: false, queryFn: () => api<RunGeo>(`${base}/layer/roads/${hours}`) });

  const bearing = horizon?.summary?.bearing_deg ?? 0;
  const at: LonLat | null = fire ? [fire.lon, fire.lat] : null;
  const path = useMemo<LonLat[] | null>(() => (at ? [destination(at, bearing + 180, 2), destination(at, bearing, 5)] : null), [fire?.lon, fire?.lat, bearing]);   // eslint-disable-line react-hooks/exhaustive-deps

  const ground = useMemo<GroundData>(() => {
    const sources: GroundData['sources'] = {};
    if (bands.data) sources.bands = bands.data;
    if (start.data) sources.start = start.data;
    if (showBurned && burned.data) sources.burned = burned.data;
    if (places.data) sources.villages = places.data;
    if (roads.data) sources.tracks = roads.data;
    if (path) sources.cutline = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path } }] };
    return { sources, screen: 'spread', burned: showBurned };
  }, [bands.data, start.data, burned.data, places.data, roads.data, showBurned, path]);

  const markers = useMemo<MapMarker[]>(() => (path ? [{ id: 'x0', lon: path[0][0], lat: path[0][1], element: cutEnd('X') }, { id: 'x1', lon: path[1][0], lat: path[1][1], element: cutEnd('X′') }] : []), [path]);

  // The camera of concept A L1050: zoom 12.3 (a phone 0.85 less) a little ahead of the fire, tilted 60 degrees and turned along the main direction; the 2D sheet is north up and flat.
  useEffect(() => {
    if (!map || !fire || !bands.data) return;
    const to = destination([fire.lon, fire.lat], bearing, 1.2);
    map.flyTo({ center: to, zoom: phone ? 11.45 : 12.3, pitch: view === '3d' ? 60 : 0, bearing: view === '3d' ? bearing : 0, duration: reduced() ? 0 : 2400, curve: 1.5, essential: true });
  }, [map, fire?.event, !!bands.data, view, phone, bearing]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the ground section along the main direction: the band (or burned) skin over the land ----
  const section = useMemo(() => {
    const head = (note: string) => <div className="prof"><div className="prof-h"><b>{tt('forecast.ground_section', 'Ground section')}</b><span className="profS">{note}</span></div></div>;
    if (run.data && !fire) return head(tt('outlook.section_nofire', 'No fire is ranked, so there is no section to draw'));
    if (!path || !bands.data) return head(tt('outlook.section_wait', 'Drawn when the bands have loaded'));
    const skinAt = (p: SectionPoint): Skin | null => {
      const b = bandAt(bands.data!, p.lon, p.lat);
      if (showBurned && burned.data && burnedAt(burned.data, p.lon, p.lat)) return { fill: b ? `sp-band${b}` : 'sp-burned', h: b ? 8 : 5 };
      return b ? { fill: `sp-band${b}`, h: 8 } : null;
    };
    const total = legKm(path[0], path[1]);
    const marks: SectionMark[] = [{ type: 'end', label: 'X', km: 0 }, { type: 'det', label: fire ? `${tt('outlook.detected', 'detected')} ${hhmm(fire.first_detection)}` : '', km: 2 }, { type: 'end', label: 'X′', km: total }];
    return <Suspense fallback={null}><GroundSection path={path} samples={240} title={tt('outlook.section_title', 'X–X′ along the main direction')} skinAt={skinAt} marks={marks} /></Suspense>;
  }, [path, bands.data, burned.data, showBurned, fire?.first_detection, run.data]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the reading ----
  const skill = run.data?.skill?.horizons[String(hours)];
  const bandName: Record<number, string> = { 3: tt('outlook.band3', 'Most likely'), 2: tt('outlook.band2', 'Likely'), 1: tt('outlook.band1', 'Possible') };
  const eye = (word: string) => `${tt('outlook.eye_spread', 'Spread outlook')} · ${word}`;
  let reading;
  if (run.isLoading) reading = <Skeleton label={tt('outlook.loading', 'Loading the spread outlook')} />;
  else if (run.error instanceof ApiError && run.error.status === 404) reading = <StateReading eye={eye(tt('outlook.replay_word', 'replay'))} title={tt('outlook.none', 'No spread outlook is available yet')} lim={tt('outlook.none_lim', 'Nothing is shown in its place.')}>{tt('outlook.none_text', 'No archived run has been loaded on this server.')}</StateReading>;
  else if (run.error || !run.data) reading = <StateReading eye={eye(tt('outlook.replay_word', 'replay'))} title={tt('outlook.error', 'Spread outlook not loaded')} lim={tt('outlook.error_lim', 'No older outlook is shown in its place.')} actions={<Btn pri onClick={() => void run.refetch()}>{tt('forecast.try_again', 'Try again')}</Btn>}>{tt('outlook.error_text', 'The server did not answer.')}</StateReading>;
  else if (!fire && live) reading = <StateReading eye={eye(tt('outlook.live_word', 'live'))} title={tt('outlook.live_none', 'No active fire in your area needs an outlook')} lim={tt('outlook.live_none_lim', 'This is not an all-clear. The live outlook covers only Karnataka and Tamil Nadu, and only fires with at least 3 satellite detections.')} actions={<Btn onClick={() => showExamples(true)}>{tt('outlook.show_examples', 'Show archived examples')}</Btn>}>{tt('outlook.live_checked', 'Checked {{when}}.', { when: dayTime(run.data.at) })}</StateReading>;
  else if (!fire) reading = <StateReading eye={eye(tt('outlook.replay_word', 'replay'))} title={tt('outlook.no_fires', 'No fires in this run')} lim={tt('outlook.none_lim', 'Nothing is shown in its place.')}>{tt('outlook.no_fires_text', 'The run holds no archived fire to rank.')}</StateReading>;
  else {
    const s = horizon?.summary, aff = horizon?.affected, st = aff?.nearest_settlement ?? null, top = aff?.bands['3'];
    reading = (
      <>
        <Head eye={`${live ? tt('outlook.active', 'Active fire') : `${tt('outlook.archived', 'Archived fire')} · ${tt('outlook.replay_word', 'replay')}`} · ${tt('outlook.detected', 'detected')} ${dayTime(fire.first_detection)}`}
          title={s ? (live ? tt('outlook.ranks_higher', 'Ranked higher toward the {{where}}', { where: pointWords(s.bearing_deg) }) : tt('outlook.more_likely', 'More likely toward the {{where}}', { where: pointWords(s.bearing_deg) })) : tt('outlook.no_summary', 'No summary for this fire')}
          peek={tt('outlook.peek', 'Next 1 to 2 days · a ranking, not a time')} />
        <Block label={live ? tt('outlook.where_live_h', 'Where it is more likely to spread') : tt('outlook.where_h', 'Where it was more likely to spread')}>
          {live && <p className="lim">{tt('outlook.issued', 'Outlook made {{when}}, from detections up to {{last}}. Recently burned ground may be missing: the satellite burned-area map is about two and a half months behind. A range officer or crew must check before acting on it.', { when: dayTime(run.data.at), last: dayTime(fire.last_detection) })}</p>}
          {live && !!run.data.not_ranked && <Lim>{tt('outlook.not_ranked', '{{n}} more active fires have no outlook in this run. See the Fires page for every fire.', { n: run.data.not_ranked })}</Lim>}
          {live && fire.degraded?.includes('sentinel2') && <Lim>{tt('outlook.no_s2', 'No clear recent satellite picture of the vegetation here; ranked without it.')}</Lim>}
          {s && <p>{tt('outlook.where_text', 'Next 1 to 2 days, through {{ground}} with {{share}} % {{cover}} cover, on slopes of about {{slope}}°. The section X–X′ runs along that direction.', { ground: GROUND[s.cover], share: Math.round(s.cover_share * 100), cover: COVER[s.cover], slope: Math.round(s.slope_deg) })}</p>}
          <Lim>{tt('outlook.rank_lim', 'A ranking of the cells within 8 km. Not a chance, not an arrival time, and not an edge the fire will stop at.')} {tt('outlook.detections', '{{count}} satellite detections.', { count: fire.n_detections })}</Lim>
          {replay && <Lim>{tt('outlook.examples_lim', '{{n}} archived fires from 2025 are shown, picked to show how to read the outlook. They are examples, not a random sample. For a fire burning now, see', { n: fires.length })} <Link to="/ops/fires">{tt('outlook.to_fires', 'Fires')}</Link>.</Lim>}
          {(live || examples) && <Btn onClick={() => showExamples(!examples)}>{examples ? tt('outlook.back_live', 'Back to active fires') : tt('outlook.show_examples', 'Show archived examples')}</Btn>}
        </Block>
        {aff && (
          <Block label={tt('outlook.bands_h', 'Three bands, ranked')}>
            <table className="counts">
              <caption className="vh">{tt('outlook.bands_h', 'Three bands, ranked')}</caption>
              <tbody>{BAND_ORDER.map(b => aff.bands[String(b)] && <tr key={b}><td><Swatch kind={`band${b}` as 'band1'} /></td><td>{bandName[b]}</td><td /><td className="n" style={{ width: 'auto' }}>{aff.bands[String(b)].area_km2} km²</td></tr>)}</tbody>
            </table>
          </Block>)}
        {aff && (
          <Block label={tt('outlook.in_way_h', 'In the way')}>
            {st
              ? <p>{st.name} {bandWords(st.band, tt)}, {st.distance_km} km {pointWords(({ N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 } as Record<string, number>)[st.bearing] ?? 0)} {tt('outlook.of_fire', 'of the fire')}.</p>
              : <p>{tt('outlook.no_places', 'No named place in the OpenStreetMap extract here. Many forest areas are thinly mapped.')}</p>}
            {top && <p>{tt('outlook.people', 'About {{n}} people live in the top band (WorldPop, about 1 km).', { n: top.people.toLocaleString('en-IN') })}</p>}
            {aff.road_names.length > 0 && <p>{tt('outlook.roads_in', 'Roads in the bands')}: {aff.road_names.join(', ')}.</p>}
            <Lim>{tt('outlook.osm_note', 'Places and roads are from OpenStreetMap, fetched when the run was made. Coverage is thin in many forest areas, so an empty list does not mean nobody lives there.')}</Lim>
          </Block>)}
        <Block label={live ? tt('outlook.check_live_h', 'How it did on past fires') : tt('outlook.check_h', 'Check against what burned')}>
          {replay && horizon?.burned_file && <Toggle label={tt('outlook.burned_toggle', 'What burned, {{h}} h after', { h: hours })} pressed={showBurned} onChange={setShowBurned} />}
          {replay && <p className="lim" id="checkLine" style={{ marginTop: 6 }}>{checkLine(showBurned && !!fire.check, fire.check, run.data.skill?.check, tt)}</p>}
          {skill && <Lim>{tt('outlook.skill', 'On {{cases}} fires from 2025 that the model had never seen, its top cells overlapped what burned {{ratio}} times as often as simply choosing the cells nearest the fire ({{model}} % against {{base}} %).', { cases: skill.cases, ratio: (skill.model_iou / skill.baseline_iou).toFixed(1), model: Math.round(skill.model_iou * 100), base: Math.round(skill.baseline_iou * 100) })}</Lim>}
          {live && skill && <Lim>{tt('outlook.live_skill_lim', 'Those figures were measured with up-to-date burned-area maps. A live run gets a map about two and a half months old, so it is likely to do worse.')}</Lim>}
          <Lim>{tt('outlook.truth_lim', 'Wind is not used; it did not improve the ranking in testing. What burned is a satellite burned-area map, not a field-checked perimeter.')}</Lim>
          <Note>{tt('outlook.control_note', 'Shown to the control room only. A range officer\'s phone never shows spread outlines: a drawn edge can be read as safe ground.')}</Note>
        </Block>
        <Advisory>{tt('outlook.advisory', ADVISORY)}</Advisory>
      </>);
  }

  // ---- the key, the context bar ----
  const aff = horizon?.affected;
  const mapKey = {
    title: tt('outlook.key_title', 'Spread outlook · a ranking'),
    rows: [
      ...BAND_ORDER.map(b => ({ mark: <Swatch key={b} kind={`band${b}` as 'band1'} />, label: bandName[b], note: aff?.bands[String(b)] ? `${aff.bands[String(b)].area_km2} km²` : '' })),
      ...(fire ? [{ mark: <svg key="det" className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x="9.5" y="2.5" width="11" height="11" fill="var(--m-ink)" stroke="var(--c-ink2)" /></svg>, label: tt('outlook.key_detected', 'Detected'), note: hhmm(fire.first_detection) }] : []),
      ...(showBurned ? [{ mark: <Swatch key="burned" kind="burned" />, label: tt('outlook.key_burned', 'Burned'), note: tt('outlook.key_burned_when', '{{h}} h after', { h: hours }) }] : []),
    ],
    note: fire ? tt('outlook.key_note', 'Not a chance, a time, or an edge the fire stops at.') : run.data ? tt('outlook.key_nofire', 'No fire is ranked in this run, so nothing is drawn. This is the key used when one is: a ranking, not a chance or a time.') : tt('outlook.key_norun', 'No run is loaded, so nothing is drawn. This is the key a run uses: a ranking, not a chance or a time.'), defaultOpen: !phone,
  };
  const chips = run.data ? (
    <>
      <span className="chip">{tt('outlook.chip', 'Outlook')} <b>{replay ? tt('outlook.chip_replay', 'replay run') : stale ? tt('outlook.chip_old', 'old run') : tt('outlook.chip_live', 'live run')}</b></span>
      {replay && <span className="chip replay"><b>REPLAY</b><span> {tt('forecast.chip_archive', '2025 archive')}</span></span>}
    </>) : null;
  const ctx = fires.length > 1 ? (
    <select className="tbtn" aria-label={tt('outlook.fire_pick', 'Fire')} value={fire?.event ?? ''} onChange={e => { setEvent(e.target.value); setShowBurned(false); }}>
      {fires.map(f => <option key={f.event} value={f.event}>{fireTitle(f, tt)}{f.state ? ` · ${f.state}` : ''}</option>)}
    </select>) : null;
  const meta = fire ? `${live ? tt('outlook.active', 'Active fire') : tt('outlook.archived', 'Archived fire')} ${fireTitle(fire, tt)} · ${dayOnly(fire.first_detection)}${replay ? ` · ${examples ? tt('outlook.replay_word', 'replay') : tt('outlook.replay_only', 'replay only, the live outlook is not running')}` : ''}` : undefined;
  const failed = run.isError && !(run.error instanceof ApiError && run.error.status === 404);

  return (
    <>
      <ShellSlots ctx={ctx} chips={chips} meta={meta} loading={run.isLoading}
        reading={<Sheet open={open} onOpenChange={setOpen} section={phone ? section : undefined}><Reading contentKey={fire?.event ?? 'state'}>{reading}</Reading></Sheet>} section={section} />
      <MapView label={tt('outlook.map', 'Likely next areas around the selected fire')} className="h-full w-full !border-0" ground={ground} bounds={null}
        onMapReady={m => setMap(m as unknown as { flyTo(o: object): void })} onViewChange={setView} layerItems={LAYER_ITEMS} markers={markers} mapKey={mapKey} bannerOn={failed || stale} />
      {stale && !failed && <Banner kind="offline"><b>{tt('outlook.old_banner', 'Old outlook, made {{when}}.', { when: dayTime(run.data!.at) })}</b> {tt('outlook.old_lim', 'No newer run has arrived. The fire may have moved.')}</Banner>}
      {failed && <Banner kind="error"><b>{tt('outlook.error_banner', 'The spread outlook could not be loaded.')}</b> {tt('outlook.error_lim', 'No older outlook is shown in its place.')}</Banner>}
    </>
  );
}
