// The Forecast reading (BUILD_SPEC.md phase 5, concept A L949-951, L966-1031): the region, one area, and the states that stand in for them.
// Every figure is said in words: the chance as "about 8 in 10", never a number, and no raw score reaches this file.
import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Swatch, LEVEL_FROM, LEVEL_WORD, LevelBadge } from '../../ui/ground/Level';
import { Act, Acts, Advisory, Block, Btn, Head, Lim } from '../../ui/ground/Reading';
import { Row, Rows, GridRef } from '../../ui/ground/Rows';
import { StateReading } from '../../ui/ground/StateCard';
import { toast } from '../../ui/ground/Toast';
import { KindMark } from '../field/Bearing';
import { stateName } from '../citizen/format';
import { actionLines, areaTitle, burningWords, expectedTotals, fireSeenWords, gridRefFor, hhmm, inWords, levelCounts, longDate, outcomeWords, recordWords, sceneWords, shareText, shortDate, vsUsual, LEVELS, type Action, type Area, type Forecast, type Scene } from './model';
import { useTt } from './tt';

const ADVISORY = 'Advisory forecast. Confirm with field observations. Terrain: Terrain Tiles, AWS Open Data (SRTM). Map: © OpenStreetMap contributors, Protomaps.';
/** shortcut: a long list is cut here; choosing a state in the context bar shows the rest. */
export const LIST_CAP = 300;

export function RegionReading({ f, areas, dayWord, archived, scene, examples, onPick }: {
  f: Forecast; areas: Area[]; dayWord: string; archived: boolean; scene?: Scene | null; examples?: ReactNode; onPick: (id: number) => void;
}) {
  const tt = useTt();
  const c = levelCounts(areas), n = areas.length, { expected, usual } = expectedTotals(areas);
  const sorted = [...areas].sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || b.expected_fires - a.expected_fires);
  const word = vsUsual(expected, usual);
  const record = archived ? (scene ? sceneWords(areas, scene.label, tt) : outcomeWords(f.outcome, f.date, tt)) : recordWords(f.yesterday, tt);
  return (
    <>
      <Head eye={`${dayWord} · ${longDate(f.date)} · ${tt('forecast.issued_at', 'issued')} ${hhmm(f.issued_at)}`} title={tt('forecast.region_title', '{{n}} areas, about 55 km each', { n })}
        peek={LEVELS.map(l => `${c[l]} ${LEVEL_WORD[l]}`).join(' · ')} />
      <Block label={tt('forecast.areas_by_level', 'Areas by level')}>
        <table className="counts">
          <caption className="vh">{tt('forecast.areas_by_level', 'Areas by level')}</caption>
          <tbody>{LEVELS.map(l => <tr key={l}><td><Swatch kind={l} /></td><td>{LEVEL_WORD[l]}</td><td>{LEVEL_FROM[l]}</td><td className="n">{c[l]}</td><td className="bar"><i style={{ width: `${n ? (c[l] / n) * 100 : 0}%` }} aria-hidden="true" /></td></tr>)}</tbody>
        </table>
      </Block>
      <Block label={tt('forecast.expected_fires', 'Expected new fires')}>
        <p>{tt('forecast.expected_line', 'About')} <b>{Math.round(expected)}</b> {tt('forecast.expected_unit', 'squares of 11 km with a fire detected')}{word ? `; ${word}` : ''}.</p>
        <Lim>{f.note}</Lim>
        {record && <Lim>{record}</Lim>}
      </Block>
      <Block label={tt('forecast.areas_highest', 'Areas, highest first')} className="list">
        <Rows label={tt('forecast.areas_highest', 'Areas, highest first')}>
          {sorted.slice(0, LIST_CAP).map(a => (
            <Row key={a.id} dataKey={a.id} mark={<Swatch kind={a.level} />} name={areaTitle(a)} sub={`${stateName(a.state)}${a.reliable ? '' : ` · ${tt('forecast.less_reliable', 'less reliable')}`}`}
              strong={LEVEL_WORD[a.level]} right={`${inWords(a.chance)}${archived && a.fire_detected ? ` · ${tt('forecast.fire_detected_short', 'fire detected')}` : ''}`} onClick={() => onPick(a.id)} />
          ))}
        </Rows>
        {sorted.length > LIST_CAP && <Lim>{tt('forecast.first_n', 'The first {{n}} areas are listed. Choose a state to see the others.', { n: LIST_CAP })}</Lim>}
      </Block>
      {examples}
      <Advisory>{tt('forecast.advisory', ADVISORY)}</Advisory>
    </>
  );
}

export function AreaReading({ area, dayWord, date, actions, archived, view2d, lookIdx, onLook, onBack, onPrint, onCard, fieldRole }: {
  area: Area; dayWord: string; date: string; actions: Action[]; archived: boolean; view2d: boolean; lookIdx: number | null;
  onLook: (i: number) => void; onBack: () => void; onPrint: () => void; onCard: () => void; fieldRole: boolean;
}) {
  const tt = useTt();
  const looks = area.look ?? [], lines = actionLines(area, actions), burning = burningWords(area, tt), seen = fireSeenWords(area, tt);
  const vs = vsUsual(area.expected_fires, area.usual_fires);
  return (
    <>
      <Head back={{ label: tt('forecast.back_list', 'All areas'), onClick: onBack }} eye={`${stateName(area.state)} · ${dayWord}, ${shortDate(date)}`} title={areaTitle(area)}
        peek={`${LEVEL_WORD[area.level]} · ${tt('forecast.n_places', '{{n}} places to look', { n: looks.length })}`}><LevelBadge level={area.level} /></Head>
      <Block label={tt('forecast.what_to_do', 'What to do')}>
        {lines.length ? lines.map(x => <Act key={x}>{x}</Act>) : <Act>{tt('forecast.no_extra', 'Nothing extra from the forecast at this level.')}</Act>}
      </Block>
      <Block label={tt('forecast.what_means', 'What it means')}>
        <p>{tt('forecast.means_a', 'A fire detection in this area is')} <b>{inWords(area.chance)}</b>. {tt('forecast.means_b', 'About {{n}} new fires expected', { n: area.expected_fires.toFixed(0) })}{vs ? `; ${vs}` : ''}.</p>
        {seen && <p><b>{seen}</b></p>}
        {burning && <p>{burning}</p>}
        <Lim>{tt('forecast.not_say', 'It does not say where inside the area, how big or how long.')}{area.reliable ? '' : ` ${tt('forecast.weak_here', 'The forecast is less reliable here.')}`}</Lim>
      </Block>
      {looks.length > 0 && (
        <Block label={tt('forecast.places_look', 'Places to look · 11 km squares')} className="list">
          <Rows label={tt('forecast.places_look', 'Places to look · 11 km squares')}>
            {looks.map((l, i) => (
              <Row key={l.cell_id} dataKey={`look-${i}`} current={lookIdx === i} mark={<KindMark kind="look" />} gridRef={view2d ? <GridRef>{gridRefFor(area, l)}</GridRef> : undefined}
                name={l.place?.name ?? tt('forecast.forest_square', 'Forest square')} sub={l.inside ? `${l.inside.name}, ${l.inside.kind.toLowerCase()}` : tt('forecast.forest_land', 'forest land')}
                strong={inWords(l.chance)} onClick={() => onLook(i)} />
            ))}
          </Rows>
          <Lim>{tt('forecast.bearings_note', 'Bearings appear on a phone, from your position when you tap Locate. Straight line, not a route.')}</Lim>
        </Block>
      )}
      <Block>
        <Acts><Btn onClick={onPrint}>{tt('forecast.print', 'Print patrol sheet')}</Btn><Btn onClick={onCard}>{tt('forecast.area_card', 'Area card')}</Btn></Acts>
        {fieldRole && <p style={{ marginTop: 8 }}><Link className="btn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} to="/field/capture">{tt('forecast.record_find', 'Report what I find')}</Link></p>}
      </Block>
      <Advisory>{tt('forecast.advisory', ADVISORY)}</Advisory>
    </>
  );
}

/** The short message for WhatsApp or SMS, in a dialog with a Copy button. */
export function AreaCard({ area, date, dayWord, actions, open, onClose }: { area: Area; date: string; dayWord: string; actions: Action[]; open: boolean; onClose: () => void }) {
  const tt = useTt(); const ref = useRef<HTMLDialogElement>(null);
  const text = shareText(area, date, dayWord, tt, actions);
  const set = (node: HTMLDialogElement | null) => { ref.current = node; if (node && open && !node.open) node.showModal(); else if (node && !open && node.open) node.close(); };
  async function copy() {
    try { await navigator.clipboard.writeText(text); toast(tt('forecast.copied', 'Copied: paste it into WhatsApp or a message')); }
    catch { toast(tt('forecast.share_failed', 'Could not copy. Select the text and copy it by hand.')); }
  }
  return (
    <dialog ref={set} onClose={onClose} aria-label={tt('forecast.area_card', 'Area card')} className="areacard">
      <h3>{tt('forecast.area_card', 'Area card')}</h3>
      <p className="card-text">{text}</p>
      <Acts><Btn pri onClick={() => void copy()}>{tt('forecast.copy', 'Copy')}</Btn><Btn onClick={onClose}>{tt('forecast.close', 'Close')}</Btn></Acts>
    </dialog>
  );
}

export const NotIssuedReading = ({ dayWord, date, otherIssued }: { dayWord: string; date: string; otherIssued: string | null }) => {
  const tt = useTt();
  return (
    <StateReading eye={`${dayWord} · ${longDate(date)}`} title={tt('forecast.not_issued_h', 'Not issued yet')} peek={tt('forecast.issued_evening', 'Issued daily in the evening, IST')}
      lim={otherIssued ? tt('forecast.other_still', '{{day}} forecast is still on its tab.', { day: `${otherIssued}'s` }) : undefined}>
      {tt('forecast.not_issued_text', '{{day}} forecast is issued in the evening, India time. Nothing is shown in its place: an older forecast would read as that day\'s.', { day: `${dayWord}'s` })}
    </StateReading>
  );
};

export const NoLiveReading = ({ dayWord, date, last, onExample }: { dayWord: string; date: string; last?: string; onExample?: () => void }) => {
  const tt = useTt();
  return (
    <StateReading eye={`${dayWord} · ${longDate(date)}`} title={tt('forecast.no_live_title', 'No live forecast has been issued yet')} peek={tt('forecast.issued_evening', 'Issued daily in the evening, IST')}
      lim={last ? tt('forecast.stale_hint', 'The last forecast issued was for {{date}}.', { date: shortDate(last) }) : undefined}
      actions={onExample ? <Btn onClick={onExample}>{tt('forecast.open_past', 'Open a past example')}</Btn> : undefined}>
      {tt('forecast.no_live_hint', 'Today\'s and tomorrow\'s forecasts appear here once the daily forecast job has run. Past examples from 2025 show how the forecast reads.')}
    </StateReading>
  );
};

export const ErrorReading = ({ dayWord, date, onRetry }: { dayWord: string; date: string; onRetry: () => void }) => {
  const tt = useTt();
  return (
    <StateReading eye={`${dayWord} · ${longDate(date)}`} title={tt('forecast.error_h', 'Forecast not loaded')} peek={tt('forecast.error_peek', 'No older forecast is shown in its place')}
      actions={<><Btn pri onClick={onRetry}>{tt('forecast.try_again', 'Try again')}</Btn><Link className="btn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} to="/offline">{tt('forecast.status_page', 'Status page')}</Link></>}>
      {tt('forecast.error_text', 'The server did not answer. No older forecast is shown in its place. Satellite detections and stations are separate and still work.')}
    </StateReading>
  );
};
