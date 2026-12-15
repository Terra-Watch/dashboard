import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { NearbyAlerts } from '../ops/NearbyAlerts';
import { api } from '../../app/http';
import { API } from '../../app/config';
import { EmergencyStrip } from '../../ui/EmergencyStrip';
import { Reading, Block, Head } from '../../ui/ground/Reading';
import { Sheet } from '../../ui/ground/Sheet';
import { ShellSlots, usePhone } from '../../ui/ground/Shell';
import { ageText, rungOfStatus } from '../../ui/ladder';
import { PushToggle } from './PushToggle';
import { MapView } from '../map/MapView';
import { boundsOf, type MapPoint, type MapPolygon } from '../map/geojson';
import { formatWhen } from './format';
import { communityBox, reportPosition, useMyCommunity } from '../../lib/community';
import { Empty, Failed, Loading, Note, Status } from './parts';
import { NoticeList } from './community/NoticesTab';

type Contact = { label: string; number: string; region?: string | null };
type NoticeItem = NoticeArea & { id: number; incident_id?: number | null; image_id?: number | null; title: string; body: string; severity: 'info' | 'advisory' | 'warning'; expires_at: string; published_at: string | null };
type NoticeArea = { id: number; title: string; severity: string; area_geojson?: { type: string; coordinates: number[][][] } | null };
type MyReport = { id: number; status: string; latitude: number; longitude: number };
type PublicReport = { id: number; label: 'unverified' | 'confirmed'; text: string; note: string | null; lat: number; lon: number; distance_km: number | null; reported_at: string; photos: string[]; photo_check?: { no_sign_of_editing: boolean; looks_like_flames_or_smoke: boolean } };
type PublicIncidents = { enabled: boolean; items: Array<{ cell: string; count: number; status: 'verified' | 'responding' | 'contained'; as_of: string }>; delay_minutes?: number };


function FlagPhoto({ incidentId, src }: { incidentId: number; src: string }) {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  const imageId = src.split('/').pop();
  if (done) return <span className="cz-lim">{t('citizen.near.flag_thanks', 'Thank you. Officials will look at it.')}</span>;
  return <button type="button" onClick={() => void api(`/api/citizen/public-photos/${incidentId}/${imageId}/flag`, { method: 'POST' }).then(() => setDone(true)).catch(() => setDone(true))} className="cz-link">{t('citizen.near.flag', 'Report this photo')}</button>;
}

function ReportCard({ item }: { item: PublicReport }) {
  const { t } = useTranslation();
  const confirmed = item.label === 'confirmed';
  return (
    <article className="cz-item">
      <span className={`cz-chip${confirmed ? '' : ' unconf'}`}>{confirmed ? t('citizen.near.confirmed', 'Confirmed by officials') : t('citizen.near.unverified', 'Unverified')}</span>
      <p style={{ marginTop: 6 }}>{confirmed ? t('citizen.near.confirmed_text', 'Fire reported and confirmed by officials.') : t('citizen.near.unverified_text', 'Reported by a citizen. Not checked by officials.')}</p>
      {item.note && <p style={{ fontStyle: 'italic' }}>“{item.note}”</p>}
      {item.photos.length > 0 && <div className="cz-row" style={{ marginTop: 8, alignItems: 'start' }}>{item.photos.map(src => <figure key={src} style={{ margin: 0, maxWidth: '100%' }}><img src={`${API}${src}`} alt={t('citizen.near.photo_alt', 'Photo sent by a citizen, not checked by officials')} loading="lazy" className="cz-photo" style={{ height: 128, width: 'auto' }} /><figcaption><FlagPhoto incidentId={item.id} src={src} /></figcaption></figure>)}</div>}
      {item.photo_check && (item.photo_check.no_sign_of_editing || item.photo_check.looks_like_flames_or_smoke) && (
        <div className="note"><b>{t('citizen.near.auto_check', 'Automatic photo check')}</b>
          <ul style={{ margin: '4px 0', paddingLeft: 18 }}>{item.photo_check.looks_like_flames_or_smoke && <li>{t('citizen.near.looks_like', 'The photo looks like it shows flames or smoke.')}</li>}{item.photo_check.no_sign_of_editing && <li>{t('citizen.near.not_edited', 'No sign it was edited or made by AI.')}</li>}</ul>
          {t('citizen.near.auto_check_note', 'A computer made this check. It can be wrong and it does not confirm a fire. Only officials can.')}</div>)}
      <p className="when">{formatWhen(item.reported_at)}{item.distance_km !== null ? ` · ${t('citizen.near.km_away', { count: item.distance_km, defaultValue: 'about {{count}} km away' })}` : ''}{` · ${t('citizen.near.area_only', 'area only, not the exact place')}`}</p>
    </article>
  );
}

export function NearMePage() {
  const { t } = useTranslation();
  const community = useMyCommunity().data?.community ?? null;
  const region = community?.state ?? '';
  const contacts = useQuery({ queryKey: ['contacts'], queryFn: () => api<{ configured: boolean; items: Contact[] }>('/api/public/contacts') });
  const notices = useQuery({ queryKey: ['notices', region], queryFn: () => api<{ items: NoticeItem[] }>(`/api/notices${region ? `?region=${region}` : ''}`) });
  const mine = useQuery({ queryKey: ['my-report-points'], queryFn: () => api<{ items: MyReport[] }>('/api/citizen/reports'), retry: false });
  const [me, setMe] = useState<{ lat: number; lon: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const reports = useQuery({
    queryKey: ['public-reports', me?.lat?.toFixed(2), me?.lon?.toFixed(2)], refetchInterval: 25_000, retry: false,
    queryFn: () => api<{ enabled: boolean; items: PublicReport[] }>(`/api/public/reports${me ? `?lat=${me.lat}&lon=${me.lon}&radius_km=50` : ''}`),
  });
  const areas = useQuery({ queryKey: ['public-incidents'], queryFn: () => api<PublicIncidents>('/api/public/incidents') });

  // The h3 library is big, so it loads only when verified fire areas exist to draw.
  const [h3, setH3] = useState<typeof import('h3-js') | null>(null);
  const hasAreas = !!areas.data?.enabled && areas.data.items.length > 0;
  useEffect(() => { if (hasAreas && !h3) void import('h3-js').then(setH3); }, [hasAreas, h3]);

  const polygons: MapPolygon[] = [
    ...(h3 && areas.data?.enabled ? areas.data.items.map(item => ({ id: item.cell, ring: h3.cellToBoundary(item.cell, true) as Array<[number, number]>, tone: 'cell' as const })) : []),
    ...(notices.data?.items ?? []).filter(item => item.area_geojson?.coordinates?.[0]).map(item => ({ id: `n${item.id}`, ring: item.area_geojson!.coordinates[0] as Array<[number, number]>, tone: item.severity === 'warning' ? 'warning' as const : 'advisory' as const })),
  ];
  const points: MapPoint[] = [
    ...(mine.data?.items ?? []).filter(item => item.latitude != null).map(item => ({ id: `r${item.id}`, lat: item.latitude, lon: item.longitude, symbol: 'report' as const, label: `#${item.id}` })),
    ...(reports.data?.enabled ? reports.data.items.map(item => ({ id: `u${item.id}`, lat: item.lat, lon: item.lon, symbol: 'report' as const, label: item.label === 'unverified' ? t('citizen.near.unverified_short', 'Unverified') : `#${item.id}` })) : []),
    ...(me ? [{ id: 'me', lat: me.lat, lon: me.lon, symbol: 'me' as const }] : []),
  ];
  const pickedReport = selected?.startsWith('u') ? reports.data?.items.find(item => item.id === Number(selected.slice(1))) : undefined;
  const pickedMine = selected?.startsWith('r') ? mine.data?.items.find(item => item.id === Number(selected.slice(1))) : undefined;
  const nearbyCount = (notices.data?.items.length ?? 0) + (areas.data?.enabled ? areas.data.items.length : 0);
  const hasNearby = nearbyCount > 0;
  const box = community ? communityBox(community) : null;
  const bounds = me ? boundsOf([me]) : polygons.length || points.length ? boundsOf([...polygons.flatMap(p => p.ring.map(([lon, lat]) => ({ lat, lon }))), ...points]) : box ? [[box[0], box[1]], [box[2], box[3]]] as [[number, number], [number, number]] : null;
  const locate = () => navigator.geolocation?.getCurrentPosition(position => { reportPosition(position.coords.latitude, position.coords.longitude); setMe({ lat: position.coords.latitude, lon: position.coords.longitude }); }, () => undefined, { enableHighAccuracy: true, timeout: 15000 });

  // A person opening this screen wants to know about their own surroundings: ask for the place straight away.
  useEffect(() => { locate(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const phone = usePhone();   // on a phone the summary line is left out; the absence sentence stays in the peek
  const absence = t('citizen.near.absence', 'Nothing shown here does not mean there is no fire. If you see smoke, report it.');
  const summary = hasNearby ? t('citizen.v2.near_some', { count: nearbyCount, defaultValue: '{{count}} official items for your area' }) : t('citizen.v2.near_none', 'No official fire items for your area right now');
  const body = (
    <>
      <Head title={t('citizen.near.title', 'Near me')}>
        {!phone && <p style={{ marginTop: 8, fontWeight: 700 }} role="status">{summary}</p>}
        <p className="lim" style={{ marginTop: 4 }}>{absence}</p>
      </Head>
      <Block>
        <div className="acts">
          <Link to="/citizen/report" className="btn pri">{t('nav.report')}</Link>
          <button type="button" className="btn" onClick={locate}>{t('field.use_position', 'Show my position')}</button>
        </div>
      </Block>
      {pickedReport && <Block label={t('citizen.near.reports', 'Reports from people nearby')}><ReportCard item={pickedReport} /><button type="button" className="cz-link" onClick={() => setSelected(null)}>{t('map.close', 'Close')}</button></Block>}
      {pickedMine && <Block label={t('citizen.near.your_report', 'Your report')}><p>{t('citizen.near.your_report', 'Your report')} #{pickedMine.id}</p><div style={{ marginTop: 8 }}><Link to={`/citizen/reports/${pickedMine.id}`} className="btn pri">{t('citizen.near.open_report', 'See its photos and steps')}</Link></div><button type="button" className="cz-link" onClick={() => setSelected(null)}>{t('map.close', 'Close')}</button></Block>}
      <section className="blk" style={{ padding: 0 }}><EmergencyStrip /></section>
      <section className="blk"><h3>{t('citizen.near.contacts', 'Emergency contacts')}</h3>
        {contacts.isLoading ? <Loading lines={1} /> : !contacts.data?.configured || !contacts.data.items.length
          ? <p>{t('citizen.near.no_contacts', 'No numbers have been set up for this service yet. In an emergency contact your local emergency services.')}</p>
          : <div className="cz-stack">{contacts.data.items.map(item => <a key={item.label + item.number} href={`tel:${item.number.replace(/[^+0-9]/g, '')}`} className="cz-call"><span>{item.label}</span><span>{item.number}</span></a>)}</div>}
      </section>
      {community && <Block><p><b>{community.name}</b></p><p className="lim">{community.forest_name} · {community.area}</p></Block>}
      <section className="blk"><h3>{t('citizen.near.notices', 'Official notices')}</h3>
        {notices.isLoading ? <Loading /> : notices.isError ? <Note kind="warning">{t('citizen.near.notices_error', 'Notices could not be loaded. Try again in a moment.')}</Note>
          : !notices.data?.items.length ? <Empty title={t('citizen.near.no_notices', 'No official notices for this area right now.')}>{t('citizen.near.no_notices_hint', 'Official notices appear here when the Control Room publishes them.')}</Empty>
          : <div>{notices.data.items.map(item => (
              <div key={item.id}><NoticeList items={[item]} />{item.incident_id && item.image_id ? <img src={`${API}/api/public/reports/${item.incident_id}/photos/${item.image_id}`} alt={t('citizen.near.notice_photo', 'Photo from the incident, shown by officials')} loading="lazy" className="cz-photo" style={{ height: 160, width: 'auto' }} /> : null}</div>))}</div>}
      </section>
      {reports.data?.enabled && (
        <section className="blk"><h3>{t('citizen.near.reports', 'Reports from people nearby')}</h3>
          {!reports.data.items.length ? <p>{t('citizen.near.no_reports', 'No reports with photos nearby right now.')}</p> : <div>{reports.data.items.map(item => <ReportCard key={item.id} item={item} />)}</div>}
          <p className="lim" style={{ marginTop: 8 }}>{t('citizen.near.reports_safety', 'Stay clear of smoke and fire. If anyone is in danger, call the emergency number.')}</p>
        </section>
      )}
      <section className="blk"><NearbyAlerts me={me} /></section>
      <section className="blk"><h3>{t('citizen.near.verified', 'Verified fire areas')}</h3>
        {areas.isLoading ? <Loading lines={2} /> : areas.isError ? <Failed onRetry={() => void areas.refetch()}>{t('citizen.near.areas_error', 'Verified fire areas could not be loaded.')}</Failed> : !areas.data?.enabled ? <p className="cz-lim">{t('landing.hero.status_none')}</p>
          : !areas.data.items.length ? <p>{t('citizen.near.none_verified', 'No verified fire areas are being shown right now.')}</p>
          : <ul className="rows">{areas.data.items.map(item => <li key={item.cell}><div className="row"><span className="kmk" /><span className="nm"><Status rung={rungOfStatus(item.status)} /><small>{ageText(item.as_of)}</small></span><span className="rt">{t('citizen.near.area_count', { count: item.count, defaultValue: '{{count}} reported here' })}</span></div></li>)}</ul>}
        <p className="lim" style={{ marginTop: 8 }}>{absence}{areas.data?.enabled && areas.data.delay_minutes !== undefined ? ` ${t('citizen.near.delay', { minutes: areas.data.delay_minutes, defaultValue: 'Shown with a delay of {{minutes}} minutes.' })}` : ''}</p>
      </section>
      <section className="blk"><h3>{t('citizen.push.title', 'Alerts on this phone')}</h3><PushToggle state={region} /></section>
      <section className="blk"><p className="lim">{t('citizen.near.map_note', 'Only verified areas, official notice areas and your own reports are shown. Your reports are private to you.')}</p></section>
    </>
  );

  return (
    <>
      <ShellSlots reading={<Sheet peek="tall" label={t('citizen.near.title', 'Near me')}><Reading contentKey={selected ?? 'none'}>{body}</Reading></Sheet>} />
      <MapView label={t('citizen.near.map', 'Map')} className="h-full w-full !border-0" points={points} polygons={polygons} bounds={bounds} selectedId={selected} onSelect={setSelected}
        mapKey={{ title: 'Key', rows: [{ mark: <span aria-hidden="true">●</span>, label: 'Reports', note: 'yours and verified' }, { mark: <span aria-hidden="true">◎</span>, label: 'You', note: 'after you tap Show my position' }], note: 'Only verified areas, official notice areas and your own reports.' }} />
    </>
  );
}
