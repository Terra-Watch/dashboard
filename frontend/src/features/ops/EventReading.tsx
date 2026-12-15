// The reading of one thing on the Ops Map, per kind (MAP_PLAN.md 7). The map does not act: every decision button opens the screen that owns the item.
// Nothing here shows a raw score or fire power; what no person has confirmed says "not confirmed".
import { useState } from 'react';
import { Link } from 'react-router';
import { Acts, Advisory, Block, Btn, Head, Lim } from '../../ui/ground/Reading';
import { Row, Rows } from '../../ui/ground/Rows';
import { formatWhen } from '../citizen/format';
import { groupHelp, groupName, reasonWords, type GroupId } from '../fires/satelliteGroups';
import { useTt } from '../forecast/tt';
import { hhmm } from '../forecast/model';
import { ScenePasses } from './ScenePasses';
import { NEWS_TYPE, type NewsItem } from './eventFeed';

export type EvKind = 'incident' | 'fire' | 'det' | 'station' | 'news' | 'archive';
export type Ev = {
  id: string; kind: EvKind; title: string; sub: string; lat: number; lon: number; time?: string; group: string; chip: string; unconfirmed: boolean;
  /** Where the owning screen is, and what the button says. */
  to?: string; open?: string; body?: string; detGroup?: GroundGroup; reasons?: string[] | null; news?: NewsItem; km?: number;
};
type GroundGroup = GroupId;

const km = (a: Ev, b: Ev) => Math.hypot((b.lon - a.lon) * 111.32 * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180), (b.lat - a.lat) * 111.32);

export function CopyLinkBtn() {
  const tt = useTt(); const [state, setState] = useState<'idle' | 'yes' | 'no'>('idle');
  const copy = () => { const w = navigator.clipboard?.writeText(window.location.href); if (!w) { setState('no'); return; } w.then(() => setState('yes'), () => setState('no')); };
  return <><Btn onClick={copy} done={state === 'yes'}>{state === 'yes' ? tt('map.link_copied', 'Link copied') : tt('map.copy_link', 'Copy link')}</Btn>{state === 'no' && <p role="status" className="lim" style={{ gridColumn: '1 / -1' }}>{tt('map.copy_failed', 'Could not copy. The link is {{link}}', { link: window.location.href })}</p>}</>;
}

export function EventReading({ ev, all, onBack, onPick }: { ev: Ev; all: Ev[]; onBack: () => void; onPick: (id: string) => void }) {
  const tt = useTt();
  const eye = ev.kind === 'incident' ? tt('map.eye_incident', 'Incident') : ev.kind === 'fire' ? tt('map.eye_fire', 'Fire from satellite') : ev.kind === 'det' ? tt('map.eye_det', 'Satellite detection')
    : ev.kind === 'station' ? tt('map.eye_station', 'Station · illustrative') : ev.kind === 'news' ? tt('map.eye_news', 'Outside alert · GDACS · context only') : tt('map.eye_archive', 'Past day · archived detection');
  const nearby = all.filter(o => o.id !== ev.id && o.kind !== 'news' && km(ev, o) <= 12).sort((a, b) => km(ev, a) - km(ev, b)).slice(0, 6);
  return (
    <>
      <Head eye={`${eye}${ev.time ? ` · ${hhmm(ev.time)}` : ''}`} title={ev.title} peek={`${ev.chip}${ev.unconfirmed ? ` · ${tt('map.not_confirmed', 'not confirmed')}` : ''}`} back={{ label: tt('map.back_events', 'Back to events'), onClick: onBack }}>
        <div className="stat">
          <span className={`chip${ev.unconfirmed ? ' unc' : ''}`}><b>{ev.chip}</b></span>
          {ev.unconfirmed && <span className="chip unc">{tt('map.not_confirmed', 'not confirmed')}</span>}
        </div>
      </Head>
      <Block label={ev.kind === 'det' ? tt('map.group_h', 'Why it is in this group') : tt('map.what', 'What it says')}>
        <p>{ev.body ?? ev.sub}</p>
        {ev.kind === 'det' && ev.detGroup && <><p style={{ marginTop: 6 }}>{groupHelp(ev.detGroup, tt)}</p>
          {reasonWords(ev.reasons, tt).length > 0 && <ul className="lim" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{reasonWords(ev.reasons, tt).map(r => <li key={r}>{r}</li>)}</ul>}
          <Lim>{tt('map.groups_only_sort', 'Groups only sort. Every detection is listed and drawn.')}</Lim></>}
        {ev.kind === 'fire' && <Lim>{tt('map.fire_note', 'Observed from satellite detections. It does not say where the fire will go or when. No spread outlook is made for a fire that is burning now.')}</Lim>}
        {ev.kind === 'news' && ev.news && <Lim>{tt('map.news_dates', 'Since {{date}}, updated {{age}}', { date: ev.news.started, age: formatWhen(ev.news.updated) })}. {tt('map.news_note', 'An outside alert, shown for context. It is not a TerraWatch incident.')}</Lim>}
        {ev.kind === 'station' && <Lim>{tt('map.station_note', 'A station alert is a check for a person, not a confirmed event. Stations are illustrative: none is deployed.')}</Lim>}
      </Block>
      <Block>
        <Acts>
          {ev.kind === 'news' && ev.news ? <a className="btn pri" style={{ display: 'grid', placeItems: 'center' }} href={ev.news.url} target="_blank" rel="noopener noreferrer">{tt('map.news_source', 'Open source (GDACS)')}</a>
            : ev.to && <Link className="btn pri" style={{ display: 'grid', placeItems: 'center' }} to={ev.to}>{ev.open}</Link>}
          {ev.kind === 'det' && <Link className="btn" style={{ display: 'grid', placeItems: 'center' }} to="/ops/fires?show=detections">{tt('map.open_in_fires', 'Open in Fires')}</Link>}
          <CopyLinkBtn />
        </Acts>
      </Block>
      {(ev.kind === 'fire' || ev.kind === 'det' || ev.kind === 'news') && <ScenePasses lat={ev.lat} lon={ev.lon} />}
      {nearby.length > 0 && (
        <Block label={tt('map.nearby', 'Nearby, within 12 km')} className="list">
          <Rows label={tt('map.nearby', 'Nearby, within 12 km')}>{nearby.map(o => <Row key={o.id} dataKey={o.id} name={o.title} sub={o.sub} strong={`${km(ev, o).toFixed(1)} km`} onClick={() => onPick(o.id)} />)}</Rows>
        </Block>)}
      <Advisory>{tt('map.adv', 'Software suggests, people decide. Satellite heat, reports and station readings are prompts for a person; only a person confirms, assigns or sends.')}</Advisory>
    </>
  );
}

export const newsTitle = (n: NewsItem, tt: (k: string, d: string) => string) => `${tt(`map.news_type.${n.type}`, NEWS_TYPE[n.type])} · ${n.level}`;
export { groupName };
