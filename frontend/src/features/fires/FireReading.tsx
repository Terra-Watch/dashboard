// The reading of one fire (MAP_PLAN.md 7, BUILD_SPEC 3.1 "Fires"): what the satellite saw pass by pass, the places near its edge, and what a person can do.
// Everything here is observed from detections. No spread outlook is made for a fire that is burning now, and nothing is sent or marked without a person pressing a button.
import { Fragment } from 'react';
import { Link } from 'react-router';
import { Acts, Advisory, Block, Btn, Head, Lim } from '../../ui/ground/Reading';
import { formatWhen } from '../citizen/format';
import { hhmm } from '../forecast/model';
import { ScenePasses } from '../ops/ScenePasses';
import { fireName, fireSub, happenedWords, nearestWords, type FireDetail, type MarkStatus } from './model';
import { StatusChip, useTt } from './parts';

const MARKS: Array<[MarkStatus, string]> = [['burning', 'Still burning'], ['handled', 'Handled'], ['out', 'Out'], ['not_forest_fire', 'Not a forest fire']];
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });

export type FireReadingProps = {
  f: FireDetail; shown: number; playing: boolean; onShow: (k: number) => void; onPlay: () => void; onBack?: () => void;
  onCrew: () => void; onWarn: () => void; onMark: (s: MarkStatus) => void; busy: boolean; failed: boolean; message: string;
};

export function FireReading({ f, shown, playing, onShow, onPlay, onBack, onCrew, onWarn, onMark, busy, failed, message }: FireReadingProps) {
  const tt = useTt(); const near = nearestWords(f, tt); const last = f.footprints.length - 1;
  return (
    <>
      <Head eye={`${tt('fires.eye', 'Fire from satellite')} · ${tt('fires.first_seen', 'first seen')} ${dayMonth(f.first_seen)} ${hhmm(f.first_seen)}`} title={fireName(f, tt)} peek={fireSub(f, tt)}
        back={onBack ? { label: tt('fires.back', 'All active fires'), onClick: onBack } : undefined}>
        <div className="stat"><StatusChip f={f} /><span className="chip"><b>{f.n_det}</b> {tt('fires.detections', 'detections')}</span><span className="chip"><b>{f.area_km2}</b> km²</span></div>
      </Head>
      <Block label={tt('fires.saw', 'What the satellite saw')}>
        <p data-testid="happened">{happenedWords(f, tt)}</p>
        {near && <p style={{ marginTop: 6 }}>{near}</p>}
        <div className="passes" role="group" aria-label={tt('fires.timeline', 'Each satellite look')} style={{ marginTop: 10 }}>
          {f.passes.map((p, k) => <button key={p.t} type="button" aria-pressed={k === shown} onClick={() => onShow(k)}>{formatWhen(p.t)}<small>{tt('fires.pass_line', '{{n}} detections · {{area}} km²', { n: p.n, area: p.area_km2 })}{p.n_new > 0 && k > 0 ? ` · ${tt('fires.pass_grew', 'grew')}` : ''}</small></button>)}
        </div>
        {last > 0 && <div className="acts" style={{ marginTop: 8 }}><Btn onClick={onPlay}>{playing ? tt('fires.pause', 'Pause') : tt('fires.replay', 'Replay how it grew')}</Btn></div>}
        <Lim>{tt('fires.no_outlook', 'No spread outlook is made for a fire that is burning now.')} {tt('fires.no_predict', 'Where it may spread next is not available for live fires yet. What is drawn is what the satellite saw.')}</Lim>
      </Block>
      <Block label={tt('fires.actions', 'What to do')}>
        <Acts>
          <Btn pri onClick={onCrew}>{busy ? tt('fires.working', 'Working') : f.tasked ? tt('fires.open_check', 'Open the check') : tt('fires.send_crew', 'Send a crew')}</Btn>
          <Btn onClick={onWarn}>{tt('fires.warn', 'Warn villages (WhatsApp or SMS)')}</Btn>
        </Acts>
        <Lim>{f.tasked ? tt('fires.tasked', 'A check is open for this fire.') : tt('fires.no_task', 'No check yet.')} {tt('fires.crew_note', 'A crew goes into the normal queue; a person still decides who goes.')}</Lim>
        <h4 style={{ margin: '12px 0 6px', fontSize: 12.5, color: 'var(--c-ink2)' }}>{tt('fires.mark_title', 'Close or confirm it')}</h4>
        <div className="acts">{MARKS.map(([s, label]) => <Btn key={s} onClick={() => onMark(s)}>{tt(`fires.mark_${s}`, label)}</Btn>)}</div>
        {failed && <p className="note" role="alert" style={{ marginTop: 8 }}>{tt('fires.action_failed', 'That did not work. Try again.')}</p>}
        {message && <p role="status" className="lim" style={{ marginTop: 8 }}>{message}</p>}
      </Block>
      <Block label={tt('fires.places', 'Places in reach')}>
        {f.places.length === 0 ? <p className="lim">{tt('fires.no_places', 'No named places within 15 km in the OpenStreetMap extract. Many forests are thinly mapped, so this does not mean nobody lives there.')}</p> : (
          <dl className="kv">{f.places.map(p => <Fragment key={`${p.name}-${p.lat}`}><dt>{p.name} · {tt(`outlook.kind.${p.kind}`, p.kind)} · {p.bearing}{p.on_side ? ` · ${tt('fires.on_side_short', 'on the side it grew toward')}` : ''}</dt><dd>{tt('fires.km_edge', '{{km}} km from the edge', { km: p.km })}</dd></Fragment>)}</dl>)}
      </Block>
      {f.stations.length > 0 && <Block label={tt('fires.stations', 'Lookout stations within 10 km')}><dl className="kv">{f.stations.map(s => <Fragment key={s.id}><dt><Link to={`/ops/stations/${s.id}`} className="underline">{s.name}</Link></dt><dd>{s.km} km</dd></Fragment>)}</dl><Lim>{tt('fires.stations_note', 'Stations are illustrative: none is deployed.')}</Lim></Block>}
      <Block label={tt('fires.facts', 'More facts')}>
        <dl className="kv"><dt>{tt('fires.first', 'First seen')}</dt><dd>{formatWhen(f.first_seen)}</dd><dt>{tt('fires.stat_last', 'Last seen')}</dt><dd>{formatWhen(f.last_seen)}</dd><dt>{tt('fires.dets', 'Detections')}</dt><dd>{f.n_det}</dd><dt>{tt('fires.stat_seen', 'Satellite looks')}</dt><dd>{f.n_passes}</dd></dl>
        <Lim>{tt('fires.size_note', 'Size is counted in 375 m satellite pixels; real fires are usually smaller than the pixels they light.')}</Lim>
      </Block>
      <ScenePasses lat={f.lat} lon={f.lon} />
      <Advisory>{tt('fires.adv', 'Software suggests, people decide. Satellite heat is a prompt for a person; only a person confirms, assigns or sends.')}</Advisory>
    </>
  );
}
