import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { api } from '../../app/http';
import { ApiError, OfflineError } from '../../app/http';
import { usePhotoHints } from '../../lib/usePhotoHints';
import { PhotoHint } from '../../ui/PhotoHint';
import { flushOutbox, retryable, submitReport, type Progress } from '../../lib/outbox';
import { EmergencyStrip } from '../../ui/EmergencyStrip';
import { Blk, Doc, Fld, Note, Panel } from './parts';
import { LiveCamera } from './LiveCamera';
import { ROSE, roseDegrees, rosePoint, type RosePoint } from '../../lib/heading';
import { useCompass } from '../../lib/useCompass';
import { MapView } from '../map/MapView';
import { STATE_BOUNDS, parseCoordinates, stateName } from './format';

const MAX_PHOTOS = 4;
const BANDS = [
  { id: 'close', en: 'Close, under 1 km' },
  { id: 'medium', en: '1 to 3 km' },
  { id: 'far', en: 'More than 3 km' },
  { id: 'unsure', en: 'Not sure' },
] as const;
type Fix = { lat: number; lon: number; accuracy?: number };

/** What the person sees, in one tap. The English text is what staff read; the label is shown in the person's language. */
const SEEN = [
  { id: 'smoke', en: 'Smoke is rising' },
  { id: 'flames', en: 'Flames are visible' },
  { id: 'both', en: 'Smoke and flames' },
  { id: 'burnt', en: 'Burnt ground, the fire may be out' },
  { id: 'unsure', en: 'Not sure what it is' },
] as const;

/** The supported state whose box contains the point; where boxes overlap, the smaller box wins. */
export function stateAt(lat: number, lon: number): string {
  const inside = Object.entries(STATE_BOUNDS).filter(([, [w, s, e, n]]) => lon >= w && lon <= e && lat >= s && lat <= n);
  inside.sort(([, a], [, b]) => (a[2] - a[0]) * (a[3] - a[1]) - (b[2] - b[0]) * (b[3] - b[1]));
  return inside[0]?.[0] ?? '';
}

/** Photo first, then one tap for what you see, the place is found for you, one button to send. Works offline for the text part. */
export function ReportPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const clientKey = useMemo(() => crypto.randomUUID(), []);
  const [coords, setCoords] = useState('');
  const [fix, setFix] = useState<Fix | null>(null);
  const [locating, setLocating] = useState(false);
  const [seen, setSeen] = useState<(typeof SEEN)[number]['id'] | ''>('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState<'now' | 'earlier'>('now');
  const [earlier, setEarlier] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState<'offline' | 'server' | null>(null);
  const [savedDetail, setSavedDetail] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [research, setResearch] = useState(false);
  const [manual, setManual] = useState(false);
  const compass = useCompass();
  const [camera, setCamera] = useState(false);
  const [heads, setHeads] = useState<(number | null)[]>([]);           // the direction the phone pointed for each photo, same order as photos
  const [picked, setPicked] = useState<RosePoint | null>(null);        // a direction chosen by hand
  const [band, setBand] = useState<(typeof BANDS)[number]['id'] | ''>('');
  const photoHints = usePhotoHints(photos);
  const previews = useMemo(() => photos.map(photo => URL.createObjectURL(photo)), [photos]);
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews]);

  const place = fix ?? parseCoordinates(coords);
  const state = place ? stateAt(place.lat, place.lon) : '';                 // the server decides the same way; a remembered or chosen state is never used
  const nearby = useQuery({ queryKey: ['nearby-reports', place?.lat.toFixed(2), place?.lon.toFixed(2)], enabled: Boolean(place && state), retry: false, staleTime: 60_000,
    queryFn: () => api<{ count: number; latest_minutes_ago: number | null; nearest_km: number | null }>(`/api/citizen/reports/nearby?lat=${place!.lat}&lon=${place!.lon}`) });
  const box = state ? STATE_BOUNDS[state] : null;
  const coordsError = coords.trim() && !fix && !parseCoordinates(coords) ? t('citizen.report.coords_bad', 'Write coordinates like 20.31, 85.82, or use your location.') : null;
  const choice = SEEN.find(item => item.id === seen);
  const description = choice ? (note.trim() ? `${choice.en}. ${note.trim()}` : choice.en) : '';
  const ready = Boolean(place && state && description.length >= 5 && (when === 'now' || earlier));
  const photoHeading = heads.find(h => h != null) ?? null;
  const aim = picked != null ? { deg: roseDegrees(picked), source: 'rose' as const } : photoHeading != null ? { deg: photoHeading, source: 'compass' as const } : null;

  function locate() {
    if (!navigator.geolocation) { setManual(true); setProblem(t('citizen.report.no_gps', 'This device cannot share its location. Type the coordinates instead.')); return; }
    setLocating(true); setProblem('');
    navigator.geolocation.getCurrentPosition(
      position => {
        const next = { lat: position.coords.latitude, lon: position.coords.longitude, accuracy: position.coords.accuracy };
        setFix(next); setCoords(''); setLocating(false);
      },
      () => { setLocating(false); setManual(true); setProblem(t('citizen.report.gps_failed', 'Could not get your location. Allow location access, or type the coordinates.')); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }
  // A person who opens this screen is reporting a fire: ask for the place straight away instead of making them find a button.
  useEffect(() => { locate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || !place) return;
    setBusy(true); setProblem('');
    const observedAt = when === 'now' ? new Date().toISOString() : new Date(earlier).toISOString();
    try {
      const sent = await submitReport('citizen', { client_key: clientKey, latitude: place.lat, longitude: place.lon, state, description, observed_at: observedAt,
        ...(aim && fix ? { bearing_deg: Math.round(aim.deg * 10) / 10 % 360, bearing_source: aim.source, distance_band: band || 'unsure', observer_latitude: fix.lat, observer_longitude: fix.lon, observer_accuracy_m: fix.accuracy } : {}) }, photos, setProgress, research);
      navigate(`/citizen/reports/${sent.id}`, { replace: true, state: { sent: true, photosTotal: sent.photosTotal, photosLeft: sent.photosLeft, photosRejected: sent.photosRejected } });
    } catch (reason) {
      if (retryable(reason)) { setSaved(reason instanceof OfflineError ? 'offline' : 'server'); setSavedDetail(reason instanceof ApiError ? reason.detail : ''); }   // kept on the phone; it will be sent again
      else setProblem(reason instanceof ApiError ? reason.detail : t('citizen.report.failed', 'The report was not sent. Nothing was lost; try again.'));
    } finally { setBusy(false); setProgress(null); }
  }

  async function tryAgain() { setBusy(true); try { await flushOutbox(); } finally { setBusy(false); } navigate('/citizen/reports'); }

  if (saved) return (
    <Doc>
      <Panel>
        <div className="blk"><h2 className="ttl">{t('citizen.report.saved_title', 'Not sent yet, but saved')}</h2></div>
        <Blk>
          <Note kind="warning" title={t('citizen.report.not_sent', 'Staff have NOT received your report yet')}>
            {saved === 'offline' ? t('citizen.report.saved', 'You have no signal, so your report and photos are saved on this phone. They will be sent automatically when the connection returns.')
              : t('citizen.report.saved_server', 'We could not reach the service just now. Your report and photos are saved on this phone and we will keep trying.')}
            {savedDetail ? ` ${savedDetail}` : ''}
          </Note>
          <p style={{ marginTop: 10 }}>{t('citizen.report.if_danger', 'If anyone is in danger, do not wait: call the emergency number now.')}</p>
          <div className="acts" style={{ marginTop: 12 }}>
            <button type="button" className="btn pri" disabled={busy} aria-busy={busy || undefined} onClick={() => void tryAgain()}>{t('citizen.report.try_now', 'Try again now')}</button>
            <Link to="/citizen/reports" className="btn">{t('nav.my_reports')}</Link>
          </div>
        </Blk>
      </Panel>
    </Doc>
  );

  const missing = [!place && t('citizen.v2.need_place', 'your place'), place && !state && t('citizen.v2.need_state', 'the state'), !choice && t('citizen.v2.need_seen', 'what you see')].filter(Boolean) as string[];
  const when_ = (n: string) => t('citizen.v2.photo_alt', { n, defaultValue: 'Photo {{n}}' });

  return (
    <form onSubmit={event => void submit(event)} noValidate>
      <Doc>
        <Panel>
          <div className="blk"><h2 className="ttl">{t('citizen.report.title', 'Report a fire')}</h2><p className="cz-lim" style={{ marginTop: 6 }}>{t('citizen.v2.subtitle', 'Staff check every report before anything is announced.')}</p></div>
        </Panel>
        <EmergencyStrip />
        {problem && <Note kind="danger">{problem}</Note>}

        <Panel label={t('citizen.v2.photo_title', 'Take a photo')}>
          <Blk>
            <h3 id="rp-photo">{t('citizen.v2.photo_title', 'Take a photo')} <span style={{ fontWeight: 500 }}>{t('citizen.v2.optional', '(helps staff, not required)')}</span></h3>
            <div className="cz-stack">
              {camera && <LiveCamera hint={t('citizen.camera.aim', 'Point the camera at the smoke or fire, then take the photo.')} heading={compass.heading} liveHeading={compass.live} blocked={compass.state === 'denied'} onClose={() => setCamera(false)}
                onCapture={shot => { setPhotos(current => [...current, shot.file].slice(0, MAX_PHOTOS)); setHeads(current => [...current, shot.heading].slice(0, MAX_PHOTOS)); setCamera(false); }} />}
              {previews.length > 0 && (
                <ul className="cz-photos">{previews.map((url, index) => (
                  <li key={url}>
                    <img src={url} alt={when_(String(index + 1))} />
                    <button type="button" className="x" onClick={() => { setPhotos(current => current.filter((_, i) => i !== index)); setHeads(current => current.filter((_, i) => i !== index)); }} aria-label={t('citizen.v2.remove_photo', 'Remove this photo')}><span aria-hidden="true">×</span></button>
                  </li>))}</ul>
              )}
              {photoHints.map((found, index) => found.length ? <div key={index}><p style={{ fontWeight: 700, fontSize: 13 }}>{when_(String(index + 1))}</p><PhotoHint hints={found} /></div> : null)}
              {photos.length === 0 && <p className="cz-lim">{t('citizen.v2.capture_tip', 'Tip: take one wide photo that includes the horizon, then one closer with something recognisable in it, like a road or a building. Stay safe and do not go closer to the fire.')}</p>}
              {photos.length > 0 && <label className="cz-check"><input type="checkbox" checked={research} onChange={event => setResearch(event.target.checked)} /><span>{t('citizen.v2.research', 'Optional: let TerraWatch keep these photos to test and improve its photo check. No one else sees them, and no name or location is kept with them. You can take this back later from your report.')}</span></label>}
              {photos.length < MAX_PHOTOS && (
                <button type="button" className="btn" onClick={() => { void compass.start(); setCamera(true); }}>{photos.length ? t('citizen.v2.add_more', 'Add another photo') : t('citizen.v2.open_camera', 'Open the camera')}</button>
              )}
            </div>
          </Blk>
        </Panel>

        {fix && photos.length > 0 && (
          <Panel label={t('citizen.dir.title', 'Which way is it?')}>
            <Blk>
              <h3 id="rp-dir">{t('citizen.dir.title', 'Which way is it?')} <span style={{ fontWeight: 500 }}>{t('citizen.v2.optional_short', '(optional)')}</span></h3>
              <p className="cz-lim" style={{ marginBottom: 10 }}>{picked == null && photoHeading != null
                ? t('citizen.dir.from_photo', { point: rosePoint(photoHeading), deg: Math.round(photoHeading), defaultValue: 'Your photo was taken facing {{point}} ({{deg}}°). If the smoke or fire was in the middle of the picture, that is the direction. If not, choose it below.' })
                : picked == null ? t('citizen.dir.no_compass', 'Your phone could not read its compass. Choose which way the smoke or fire is from where you stand.')
                : t('citizen.dir.picked', 'Direction chosen by you.')}</p>
              <div role="radiogroup" aria-label={t('citizen.dir.title', 'Which way is it?')} className="cz-choices cols4">
                {ROSE.map(point => {
                  const active = picked === point;
                  return <button key={point} type="button" role="radio" aria-checked={active} className="cz-choice" onClick={() => setPicked(active ? null : point)}>{point}</button>;
                })}
              </div>
              <h3 style={{ margin: '14px 0 8px' }}>{t('citizen.dir.far', 'How far is it? Your best guess.')}</h3>
              <div role="radiogroup" aria-label={t('citizen.dir.far', 'How far is it? Your best guess.')} className="cz-choices cols2">
                {BANDS.map(item => {
                  const active = band === item.id;
                  return <button key={item.id} type="button" role="radio" aria-checked={active} className="cz-choice" onClick={() => setBand(active ? '' : item.id)}>{t(`citizen.dir.band.${item.id}`, item.en)}</button>;
                })}
              </div>
            </Blk>
          </Panel>
        )}

        <Panel label={t('citizen.v2.seen_title', 'What do you see?')}>
          <Blk>
            <h3 id="rp-seen">{t('citizen.v2.seen_title', 'What do you see?')}</h3>
            <div role="radiogroup" aria-labelledby="rp-seen" className="cz-choices">
              {SEEN.map(item => {
                const active = seen === item.id;
                return (
                  <button key={item.id} type="button" role="radio" aria-checked={active} className="cz-choice" onClick={() => setSeen(item.id)}>
                    <span>{t(`citizen.v2.seen.${item.id}`, item.en)}</span>{active && <span aria-hidden="true">✓</span>}
                  </button>
                );
              })}
            </div>
          </Blk>
          <Blk>
            <div className="cz-stack">
              <Fld label={t('citizen.v2.note', 'Anything else? (optional)')} hint={t('citizen.v2.note_hint', 'How big, which direction it is spreading, a landmark.')}><textarea rows={2} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} /></Fld>
              <div className="cz-radios" role="radiogroup" aria-label={t('citizen.v2.when', 'When?')}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{t('citizen.v2.when', 'When?')}</span>
                {(['now', 'earlier'] as const).map(value => <label key={value}><input type="radio" name="when" checked={when === value} onChange={() => setWhen(value)} />{value === 'now' ? t('citizen.report.now', 'Right now') : t('citizen.report.earlier', 'Earlier')}</label>)}
              </div>
              {when === 'earlier' && <Fld label={t('citizen.report.when', 'When did you see it?')}><input type="datetime-local" max={new Date().toISOString().slice(0, 16)} value={earlier} onChange={event => setEarlier(event.target.value)} /></Fld>}
            </div>
          </Blk>
        </Panel>

        {nearby.data && nearby.data.count > 0 && <Note>{t('citizen.v2.nearby', { count: nearby.data.count, minutes: nearby.data.latest_minutes_ago, km: nearby.data.nearest_km, defaultValue: 'Someone nearby has already reported this ({{count}} report(s), the latest {{minutes}} min ago, about {{km}} km away). Send yours too: more reports help officials confirm it faster.' })}</Note>}

        <Panel label={t('citizen.v2.place_title', 'Where is it?')}>
          <Blk>
            <h3 id="rp-place">{t('citizen.v2.place_title', 'Where is it?')}</h3>
            <div className="cz-stack">
              <div role="status" className={`cz-place${place ? ' ok' : ''}`}>
                <span className="cz-mk" aria-hidden="true">{place ? '✓' : '?'}</span>
                <div className="grow">
                  <b>{locating ? t('citizen.v2.locating', 'Finding your place...') : place ? t('citizen.v2.place_found', 'Place found') : t('citizen.v2.place_missing', 'Place not set yet')}{state ? ` · ${stateName(state)}` : ''}</b>
                  {place && <span className="cz-lim">{place.lat.toFixed(4)}, {place.lon.toFixed(4)}{fix?.accuracy ? ` (±${Math.round(fix.accuracy)} m)` : ''}</span>}
                  {place && <span className="cz-lim" style={{ display: 'block' }}>{t('citizen.report.pin_hint', 'The pin is where the smoke or fire is, not necessarily where you stand. Tap the map to move it.')}</span>}
                </div>
                <button type="button" className="btn small" style={{ flex: 'none' }} onClick={locate} disabled={locating} aria-busy={locating || undefined}>{t('citizen.v2.locate_again', 'Use my location')}</button>
              </div>
              <div><button type="button" onClick={() => setManual(value => !value)} aria-expanded={manual} className="cz-link">{manual ? t('citizen.v2.hide_manual', 'Hide the map') : t('citizen.v2.show_manual', 'The fire is somewhere else: choose on the map')}</button></div>
              {manual && (
                <div className="cz-stack">
                  <MapView defaultView="2d" label={t('citizen.report.pick', 'Tap the map to place the pin')} points={place ? [{ id: 'pin', lat: place.lat, lon: place.lon, symbol: 'me' }] : []} bounds={place ? [[place.lon - 0.02, place.lat - 0.02], [place.lon + 0.02, place.lat + 0.02]] : box ? [[box[0], box[1]], [box[2], box[3]]] : null} onMapClick={(lat, lon) => { setFix(null); setCoords(`${lat.toFixed(5)}, ${lon.toFixed(5)}`); }} className="h-64" />
                  <Fld label={t('citizen.report.coords', 'Or type the coordinates')} error={coordsError}><input inputMode="decimal" placeholder="20.31, 85.82" value={coords} aria-invalid={coordsError ? true : undefined} onChange={event => { setCoords(event.target.value); setFix(null); }} /></Fld>
                </div>
              )}
              {place && !state && <Note kind="danger">{t('citizen.report.outside', 'This position is outside India. Move the pin, or call your local emergency number.')}</Note>}
            </div>
          </Blk>
        </Panel>

        <div className="cz-send">
          {progress && <p role="status" aria-live="polite" style={{ fontWeight: 700, color: 'var(--c-ink)' }}>{progress.step === 'saved' ? t('citizen.progress.saved', 'Saved on this phone. Sending…')
            : progress.step === 'sending' ? t('citizen.progress.sending', 'Sending your report…')
            : t('citizen.progress.photo', { n: progress.photo, of: progress.of, defaultValue: 'Uploading photo {{n}} of {{of}}…' })}</p>}
          <button type="submit" className="btn pri" disabled={busy || !ready} aria-busy={busy || undefined}>{t('citizen.report.send', 'Send report')}</button>
          {!ready && missing.length > 0 && <p>{t('citizen.v2.still_need', { items: missing.join(', '), defaultValue: 'Still needed: {{items}}.' })}</p>}
        </div>
      </Doc>
    </form>
  );
}
