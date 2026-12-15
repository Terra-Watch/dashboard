import { type FormEvent, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { ApiError, api } from '../../app/http';
import { parseCoordinates } from '../citizen/format';
import { Area, Msg, Pick, Press, Text } from '../incidents/parts';
import { communityBox, useCommunities } from '../../lib/community';
import { MapView } from '../map/MapView';
import { useOpsRegion } from './useOps';

const SOURCES = ['phone', 'radio', 'field_staff', 'other'];
const SIZES = ['unknown', 'small', 'medium', 'large'];

/** For a report that arrives some other way (a phone call, the radio, a colleague). It enters the queue as an unchecked report like any other. */
export function LogReportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const region = useOpsRegion();
  const clientKey = useMemo(() => crypto.randomUUID(), []);
  const [slug, setSlug] = useState(region);
  const communities = useCommunities();
  const chosen = (communities.data?.items ?? []).find(c => c.slug === slug);
  const state = chosen?.state ?? '';
  const [source, setSource] = useState('');
  const [size, setSize] = useState('unknown');
  const [coords, setCoords] = useState('');
  const [notes, setNotes] = useState('');
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const place = parseCoordinates(coords);
  const box = chosen ? communityBox(chosen) : null;
  const ready = Boolean(state && source && place && notes.trim().length >= 5);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !place) return;
    setBusy(true); setProblem('');
    try {
      const created = await api<{ id: number }>('/api/incidents', { method: 'POST', json: { client_key: clientKey, source, size, notes: notes.trim(), state, latitude: place.lat, longitude: place.lon, observed_at: when ? new Date(when).toISOString() : new Date().toISOString() } });
      navigate(`/ops/incidents/${created.id}`);
    } catch (reason) { setProblem(reason instanceof ApiError ? reason.detail : t('auth.network')); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={event => void submit(event)} noValidate className="dwrap dnarrow">
      <div className="dtop">
        <div>
          <Link to="/ops/queue" className="doclink">‹ {t('ops.back_queue', 'Back to the queue')}</Link>
          <h2>{t('ops.log.title', 'Log a report')}</h2>
          <p>{t('ops.log.sub', 'For a report that came by phone, radio or from a colleague. It joins the queue as not yet checked.')}</p>
        </div>
      </div>
      {problem && <Msg kind="danger">{problem}</Msg>}
      <div className="dpanel"><div className="blk">
        <div className="frow">
          <Pick label={t('ops.log.community', 'Community')} value={slug} onChange={event => setSlug(event.target.value)}>
            <option value="">{t('citizen.report.choose', 'Choose')}</option>{(communities.data?.items ?? []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </Pick>
          <Pick label={t('ops.log.source', 'How it reached us')} value={source} onChange={event => setSource(event.target.value)}>
            <option value="">{t('citizen.report.choose', 'Choose')}</option>{SOURCES.map(s => <option key={s} value={s}>{t(`ops.log.src.${s}`, s.replace('_', ' '))}</option>)}
          </Pick>
        </div>
        <Text label={t('ops.log.coords', 'Place (latitude, longitude)')} inputMode="decimal" placeholder="20.31, 85.82" value={coords} onChange={event => setCoords(event.target.value)}
          error={coords.trim() && !place ? t('citizen.report.coords_bad', 'Write coordinates like 20.31, 85.82.') : null} hint={t('ops.log.map_hint', 'Or click the map.')} />
        <MapView defaultView="2d" label={t('ops.log.map', 'Choose the place on the map')} points={place ? [{ id: 'picked', lat: place.lat, lon: place.lon, symbol: 'report' }] : []}
          bounds={box ? [[box[0], box[1]], [box[2], box[3]]] : null} onMapClick={(lat, lon) => setCoords(`${lat.toFixed(5)}, ${lon.toFixed(5)}`)} className="pickmap" mapKey={{ title: t('ops.log.key_title', 'Place of the report'), rows: [{ mark: <i className="qm report" aria-hidden="true" />, label: t('ops.log.key_pick', 'Chosen place'), note: t('ops.q.not_confirmed', 'not confirmed') }], defaultOpen: false }} />
        <div className="frow">
          <Pick label={t('ops.log.size', 'Size, as described')} value={size} onChange={event => setSize(event.target.value)}>{SIZES.map(s => <option key={s} value={s}>{t(`ops.log.size.${s}`, s)}</option>)}</Pick>
          <Text label={t('ops.log.when', 'Seen at (leave empty for now)')} type="datetime-local" value={when} onChange={event => setWhen(event.target.value)} />
        </div>
        <Area label={t('ops.log.notes', 'What was reported')} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} hint={t('ops.log.notes_hint', 'Say who reported it and what they saw.')} />
        <Press type="submit" pri loading={busy} disabled={!ready}>{t('ops.log.submit', 'Add to the queue')}</Press>
      </div></div>
    </form>
  );
}
