// The Forecast screen, one for the control room (/ops/forecast) and the range officer (/field/forecast) (BUILD_SPEC.md phase 5, concept A L873-895, L966-1031).
// Desk: the map in the stage, the reading on the right, the ground section under the stage. Phone: the map, the reading as a bottom sheet (peek and open).
// Live and Past examples are two sources that never meet: a Past example reads from the archive and says so in the banner and a REPLAY chip; the live
// forecast is never filled from it, and a day that is not issued, or did not load, shows that state and no older forecast.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useSession } from '../../app/session';
import { Banner, BannerButton } from '../../ui/ground/Banner';
import { DaySwitch } from '../../ui/ground/DaySwitch';
import { LEVEL_FROM, LEVEL_WORD, Swatch } from '../../ui/ground/Level';
import { Reading } from '../../ui/ground/Reading';
import { Sheet } from '../../ui/ground/Sheet';
import { ShellSlots, usePhone } from '../../ui/ground/Shell';
import { Skeleton } from '../../ui/ground/Skeleton';
import { Toast } from '../../ui/ground/Toast';
import { stateName } from '../citizen/format';
import { areaFeatures, boundsOf, cellBox, forestAt, forestByArea, wordFeatures, areaOfCell, type GroundArea } from '../map/geojson';
import { cutEnd, flag, gridRef } from '../map/marks';
import { MapView, type GroundData, type MapMarker } from '../map/MapView';
import { legKm, type LonLat, type SectionMark, type SectionPoint, type Skin } from '../map/section';
import type { GroundKey, ViewMode } from '../map/style';
import { failed, useDates, useForecast, useForestShapes } from './api';
import { AreaCard, AreaReading, ErrorReading, NoLiveReading, NotIssuedReading, RegionReading } from './ForecastReading';
import { dayChoices, dayMonthYear, defaultDay, exampleItems, gridRefFor as gridRefOf, hhmm, LEVELS, shortDate, type Area, type DayKey, type ExampleItem, type Forecast } from './model';
import { PastExamplesBlock, PastExamplesMenu } from './PastExamples';
import { PrintSheet, type PrintShot } from './PrintSheet';
import { useTt } from './tt';


const GroundSection = lazy(() => import('../map/GroundSection'));
const LAYER_ITEMS: GroundKey[] = ['levels', 'names', 'water', 'roads', 'contours', 'cut'];   // Stations is left out: nothing about stations is drawn on this screen
const INDIA: Array<{ lat: number; lon: number }> = [{ lat: 8, lon: 70 }, { lat: 35, lon: 97 }];
const REGION_CAMERA = { pitch: 48, bearing: -8 }, AREA_CAMERA = { pitch: 58, bearing: -18 };
const EMPTY = { type: 'FeatureCollection' as const, features: [] };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const raf = () => new Promise<void>(r => requestAnimationFrame(() => r()));

const subscribeOnline = (cb: () => void) => { window.addEventListener('online', cb); window.addEventListener('offline', cb); return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); }; };

const corners = (a: Pick<Area, 'bbox'>) => { const [w, s, e, n] = cellBox(a.bbox); return [{ lat: s, lon: w }, { lat: n, lon: e }]; };
const lookSquare = (l: { lat: number; lon: number }) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon', coordinates: [[[l.lon - 0.05, l.lat - 0.05], [l.lon + 0.05, l.lat - 0.05], [l.lon + 0.05, l.lat + 0.05], [l.lon - 0.05, l.lat + 0.05], [l.lon - 0.05, l.lat - 0.05]]] } });
const line = (path: LonLat[]) => ({ type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString', coordinates: path } }] });

export function BoardPage() {
  const tt = useTt();
  const phone = usePhone();
  const { role } = useSession();
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const liveDates = useDates('live'), archive = useDates('archive');
  const [dayKey, setDayKey] = useState<DayKey | null>(null);
  const [example, setExample] = useState<ExampleItem | null>(null);
  const [stateFilter, setStateFilter] = useState('');
  const [sel, setSel] = useState<number | null>(null);
  const [lookIdx, setLookIdx] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<ViewMode>('3d');
  const [forced, setForced] = useState<ViewMode | null>(null);
  const [card, setCard] = useState(false);
  const [shot, setShot] = useState<PrintShot | null>(null);
  const mapRef = useRef<{ flyTo(o: object): void; once(e: string, cb: () => void): void; getCanvas(): HTMLCanvasElement } | null>(null);

  // ---- which forecast is on screen ----
  const live = liveDates.data?.mode === 'live' ? liveDates.data : null;      // a replayed day is never shown as live
  const choices = dayChoices(live?.dates ?? []);
  const key = dayKey ?? defaultDay(choices), choice = choices.find(c => c.key === key)!;
  const liveQ = useForecast(!example && live && choice.issued ? choice.date : null, 'live');
  const exampleQ = useForecast(example?.date ?? null, 'archive');
  const forecast: Forecast | null = example ? exampleQ.data ?? null : liveQ.data?.mode === 'live' ? liveQ.data : null;
  const dayWord = example ? tt('forecast.past_example', 'Past example') : key === 'today' ? tt('forecast.day_today', 'Today') : tt('forecast.day_tomorrow', 'Tomorrow');
  const date = example ? example.date : choice.date;

  type Status = 'loading' | 'error' | 'nolive' | 'notissued' | 'ready';
  let status: Status; let retry = () => void 0 as unknown;
  if (example) { status = exampleQ.isError ? 'error' : forecast ? 'ready' : 'loading'; retry = () => exampleQ.refetch(); }
  else if (liveDates.isLoading) status = 'loading';
  else if (failed(liveDates.error)) { status = 'error'; retry = () => liveDates.refetch(); }
  else if (!live || !choices.some(c => c.issued)) status = 'nolive';
  else if (!choice.issued) status = 'notissued';
  else if (liveQ.isError) { status = 'error'; retry = () => liveQ.refetch(); }
  else if (liveQ.isLoading || !liveQ.data) status = 'loading';
  else status = forecast ? 'ready' : 'nolive';
  const ready = status === 'ready' && forecast !== null;

  const items = useMemo(() => exampleItems(archive.data?.dates ?? [], archive.data?.scenes ?? []), [archive.data]);
  const scene = example ? archive.data?.scenes?.find(s => s.id === example.key) ?? null : null;
  const states = useMemo(() => [...new Set((forecast?.areas ?? []).map(a => a.state))].sort((a, b) => stateName(a).localeCompare(stateName(b))), [forecast]);
  const scoped = useMemo(() => (forecast?.areas ?? []).filter(a => !stateFilter || a.state === stateFilter), [forecast, stateFilter]);
  const chosen = scoped.find(a => a.id === sel) ?? null;

  const pickDay = (k: DayKey) => { setExample(null); setDayKey(k); setSel(null); setStateFilter(''); setLookIdx(null); };
  const pickExample = (item: ExampleItem) => { setExample(item); setSel(null); setLookIdx(null); setStateFilter(item.state); };
  const back = () => { setExample(null); setSel(null); setStateFilter(''); setLookIdx(null); };
  const choose = (id: number | null) => { setSel(id); setLookIdx(null); setCard(false); if (id !== null && phone) setOpen(false); };

  // ---- the ground: forest by area, area frames, words, the looks and the section line ----
  const cells = useForestShapes().data;
  const gAreas = useMemo<GroundArea[]>(() => (ready ? forecast!.areas : []).map(a => ({ id: a.id, bbox: a.bbox, level: a.level, name: a.name, reliable: a.reliable })), [ready, forecast]);
  const levelOf = useCallback((lon: number, lat: number) => { if (!cells) return null; const k = forestAt(cells, lon, lat); return k === null ? null : areaOfCell(k, gAreas)?.level ?? null; }, [cells, gAreas]);

  const path = useMemo<LonLat[] | null>(() => {
    if (!ready) return null;
    if (chosen) {
      const looks = [...(chosen.look ?? [])].sort((p, q) => p.lon - q.lon || q.lat - p.lat), [w, , e] = chosen.bbox;
      return looks.length ? [[w + 0.01, looks[0].lat], ...looks.map(l => [l.lon, l.lat] as LonLat), [e - 0.01, looks[looks.length - 1].lat]] : [[w + 0.01, chosen.lat], [e - 0.01, chosen.lat]];
    }
    const one = new Set(scoped.map(a => a.state)).size === 1;      // a west to east line through one state only: across several the line would cross land that is not in the scope
    if (!one || !scoped.length) return null;
    const west = Math.min(...scoped.map(a => cellBox(a.bbox)[0])), east = Math.max(...scoped.map(a => cellBox(a.bbox)[2]));
    const lat = (Math.min(...scoped.map(a => cellBox(a.bbox)[1])) + Math.max(...scoped.map(a => cellBox(a.bbox)[3]))) / 2;
    return [[west + 0.05, lat], [east - 0.05, lat]];
  }, [ready, chosen, scoped]);

  const ground = useMemo<GroundData>(() => {
    const sources: GroundData['sources'] = { forest: cells ? forestByArea(cells, gAreas) : EMPTY };
    if (ready) {
      sources.areas = areaFeatures(gAreas);
      sources.words = wordFeatures(gAreas.filter(a => a.level !== 'none'), l => LEVEL_WORD[l as keyof typeof LEVEL_WORD]);
      if (chosen?.look?.length) sources.look = { type: 'FeatureCollection', features: chosen.look.map(lookSquare) };
    }
    if (path) sources.cutline = line(path);
    return { sources, screen: 'forecast', levelsReady: ready, area: chosen?.id ?? null };
  }, [cells, gAreas, ready, chosen, path]);

  const bounds = useMemo(() => boundsOf(chosen ? corners(chosen) : scoped.length ? scoped.flatMap(corners) : INDIA), [chosen, scoped]);

  const focusLook = useCallback((i: number) => {
    const l = chosen?.look?.[i]; if (!l) return;
    setLookIdx(i);
    mapRef.current?.flyTo({ center: [l.lon, l.lat], zoom: 11, pitch: view === '3d' ? 62 : 0, bearing: view === '3d' ? -20 : 0, duration: reduced() ? 0 : 1200, essential: true });
  }, [chosen, view]);

  const markers = useMemo<MapMarker[]>(() => {
    if (!chosen || !path) return [];
    const out: MapMarker[] = [{ id: 'x0', lon: path[0][0], lat: path[0][1], element: cutEnd('X') }, { id: 'x1', lon: path[path.length - 1][0], lat: path[path.length - 1][1], element: cutEnd('X′') }];
    (chosen.look ?? []).forEach((l, i) => {
      if (view === '2d') out.push({ id: `g${i}`, lon: l.lon, lat: l.lat, element: gridRef(gridRefOf(chosen, l)) });
      else out.push({ id: `f${i}`, lon: l.lon, lat: l.lat, anchor: 'bottom-left', element: flag(l.place?.name ?? tt('forecast.forest_square', 'Forest square'), l.inside?.name ?? '', () => focusLook(i), i === lookIdx) });
    });
    return out;
  }, [chosen, path, view, lookIdx, focusLook]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- the ground section strip ----
  const section = useMemo(() => {
    if (!ready) return undefined;
    if (!path) return <div className="prof"><div className="prof-h"><b>{tt('forecast.ground_section', 'Ground section')}</b><span className="profS">{tt('forecast.choose_section', 'Choose an area to draw its ground section')}</span></div></div>;
    const skinAt = (p: SectionPoint): Skin | null => { const level = levelOf(p.lon, p.lat); return level === null ? null : { fill: `sp-${level}`, h: chosen ? 7 : 6 }; };
    const legs: number[] = [0]; for (let i = 1; i < path.length; i++) legs.push(legs[i - 1] + legKm(path[i - 1], path[i]));
    const marks: SectionMark[] = [{ type: 'end', km: 0, label: 'X' }, ...(chosen ? path.slice(1, -1).map((_, i) => ({ type: 'flag' as const, km: legs[i + 1] })) : []), { type: 'end', km: legs[legs.length - 1], label: 'X′' }];
    return <Suspense fallback={null}><GroundSection path={path} samples={chosen ? 240 : 260} title={chosen ? tt('forecast.section_area', 'X–X′ through the places to look') : tt('forecast.section_region', 'X–X′, west to east across the region')} skinAt={skinAt} marks={marks} /></Suspense>;
  }, [ready, path, chosen, levelOf]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- keyboard and focus: Escape goes back to all areas and the area's row takes focus ----
  const lastSel = useRef<number | null>(null);
  useEffect(() => {
    if (sel !== null && chosen) { lastSel.current = sel; const h = document.querySelector<HTMLElement>('#insp h2.ttl'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
    else if (lastSel.current !== null) { const id = lastSel.current; lastSel.current = null; document.querySelector<HTMLElement>(`#insp [data-row="${id}"]`)?.focus(); }
  }, [sel, chosen?.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && sel !== null && !document.querySelector('.pop.open, dialog[open]')) choose(null); };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [sel]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- print patrol sheet: the 2D sheet of this area ----
  async function printSheet() {
    const map = mapRef.current; if (!map || !chosen) return;
    const host = document.querySelector<HTMLElement>('[data-testid="map"]'), prev: ViewMode = host?.dataset.view === '2d' ? '2d' : '3d';
    if (prev !== '2d') { setForced('2d'); await raf(); await Promise.race([new Promise<void>(r => map.once('idle', () => r())), new Promise<void>(r => setTimeout(r, 4000))]); }
    await raf();
    const frame = document.getElementById('sheet');
    setShot({ map: map.getCanvas().toDataURL('image/png'), frame: frame?.innerHTML ?? '', frameBox: frame?.getAttribute('viewBox') ?? '0 0 1 1' });
    await raf(); await raf();
    let restored = false;
    const restore = () => { if (restored) return; restored = true; window.removeEventListener('afterprint', restore); if (prev !== '2d') { setForced(prev); setTimeout(() => setForced(null), 50); } else setForced(null); };
    window.addEventListener('afterprint', restore); setTimeout(restore, 2000);   // shortcut: some browsers never send afterprint; the view is put back after two seconds anyway
    window.print();
  }

  // ---- what the context bar, the banner, the key and the reading say ----
  const phoneBlock = phone ? <PastExamplesBlock items={items} onPick={pickExample} /> : null;
  const readingNode = !ready || !forecast
    ? (status === 'loading' ? <Skeleton label={tt('forecast.loading', 'Loading the forecast')} />
      : status === 'error' ? <ErrorReading dayWord={dayWord} date={date} onRetry={() => void retry()} />
      : status === 'notissued' ? <NotIssuedReading dayWord={dayWord} date={choice.date} otherIssued={choices.find(c => c.key !== key && c.issued) ? (key === 'today' ? tt('forecast.day_tomorrow', 'Tomorrow') : tt('forecast.day_today', 'Today')) : null} />
      : <NoLiveReading dayWord={dayWord} date={choice.date} last={live?.latest} onExample={items.length ? () => pickExample(items[0]) : undefined} />)
    : chosen
      ? <AreaReading area={chosen} dayWord={dayWord} date={forecast.date} actions={forecast.actions} archived={!!example} view2d={view === '2d'} lookIdx={lookIdx} onLook={focusLook} onBack={() => choose(null)}
          onPrint={() => void printSheet()} onCard={() => setCard(true)} fieldRole={role !== 'control_room'} />
      : <RegionReading f={forecast} areas={scoped} dayWord={dayWord} archived={!!example} scene={stateFilter && scene?.state === stateFilter ? scene : null} onPick={choose} examples={phoneBlock} />;
  const readingKey = ready ? (chosen ? `a${chosen.id}` : 'region') : status;

  const banner = example
    ? <Banner kind="example" action={<BannerButton onClick={back}>{tt('forecast.back_today', 'Back to today')}</BannerButton>}><b>{tt('forecast.example_banner', 'Past example, {{date}}.', { date: dayMonthYear(example.date, true) })}</b> {tt('forecast.example_banner2', 'Archived, not today\'s forecast.')}</Banner>
    : status === 'error' ? <Banner kind="error" action={<BannerButton onClick={() => void retry()}>{tt('forecast.try_again', 'Try again')}</BannerButton>}><b>{tt('forecast.error_banner', '{{day}} forecast could not be loaded.', { day: `${dayWord}'s` })}</b> {tt('forecast.error_banner2', 'No older forecast is shown in its place.')}</Banner>
    : !online && forecast ? <Banner kind="offline"><b>{tt('forecast.offline', 'Offline.')}</b> {tt('forecast.offline_text', 'Showing the forecast issued at {{time}} on {{date}}.', { time: hhmm(forecast.issued_at), date: shortDate(forecast.date) })}</Banner>
    : null;

  const keyNote = ready ? tt('forecast.key_note', 'Chance a fire is detected in the area. Not where inside it, how big or how long. Grey forest has no rating here.')
    : status === 'notissued' ? tt('forecast.key_none_notissued', 'No level is painted. {{day}} is not issued yet.', { day: dayWord }) : status === 'error' ? tt('forecast.key_none_error', 'No level is painted. The forecast did not load.') : status === 'loading' ? tt('forecast.key_none_loading', 'No level is painted. Loading.') : tt('forecast.key_none_nolive', 'No level is painted. No live forecast has been issued.');
  const mapKey = { title: tt('forecast.key_title', 'Forecast level · forest land'), rows: ready ? LEVELS.map(l => ({ mark: <Swatch key={l} kind={l} />, label: LEVEL_WORD[l], note: LEVEL_FROM[l] })) : [], note: keyNote, defaultOpen: !phone };

  const chips = example ? <span className="chip replay"><b>REPLAY</b><span> {tt('forecast.chip_archive', '2025 archive')}</span></span>
    : status === 'error' ? <span className="chip">{tt('forecast.chip_forecast', 'Forecast')} <b>{tt('forecast.chip_not_received', 'not received')}</b></span>
    : forecast ? <span className="chip">{tt('forecast.chip_forecast', 'Forecast')} <b>{tt('forecast.chip_issued', 'issued')} {hhmm(forecast.issued_at)}</b></span> : null;

  const ctx = (
    <>
      <DaySwitch choices={choices} value={example ? null : key} onChange={pickDay} phone={phone} />
      {items.length > 0 && <PastExamplesMenu items={items} currentKey={example?.key ?? null} onPick={pickExample} />}
      {states.length > 1 && (
        <select className="tbtn" aria-label={tt('forecast.state', 'State')} value={stateFilter} onChange={e => { setStateFilter(e.target.value); choose(null); }}>
          <option value="">{tt('forecast.all_states', 'All states')}</option>{states.map(s => <option key={s} value={s}>{stateName(s)}</option>)}
        </select>)}
    </>
  );

  return (
    <>
      <ShellSlots ctx={ctx} chips={chips} meta={stateFilter ? stateName(stateFilter) : undefined} loading={status === 'loading'}
        reading={<Sheet open={open} onOpenChange={setOpen} section={phone ? section : undefined}><Reading contentKey={readingKey}>{readingNode}</Reading></Sheet>} section={section} />
      <MapView label={tt('forecast.map', 'Forecast areas')} className="h-full w-full !border-0" ground={ground} bounds={bounds} fitBoundsKey={`${status}:${stateFilter}:${sel ?? 'all'}:${forecast?.date ?? ''}:${example?.key ?? ''}`}
        fitCamera={chosen ? AREA_CAMERA : REGION_CAMERA} layerItems={LAYER_ITEMS} layersOff={['roads']} mapKey={mapKey} sheetGrid={chosen ? cellBox(chosen.bbox) : null} markers={markers} bannerOn={banner !== null}
        onAreaPick={choose} onMapReady={m => { mapRef.current = m as unknown as typeof mapRef.current; }} forcedView={forced} onViewChange={setView} />
      {banner}
      <Toast />
      {chosen && <AreaCard area={chosen} date={forecast!.date} dayWord={dayWord} actions={forecast!.actions} open={card} onClose={() => setCard(false)} />}
      {chosen && ready && <PrintSheet area={chosen} date={forecast!.date} issuedAt={forecast!.issued_at} actions={forecast!.actions} shot={shot} archived={!!example} />}
    </>
  );
}
