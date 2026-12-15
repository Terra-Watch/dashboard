import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, api } from '../../app/http';
import { useSession } from '../../app/session';
import { Button, CheckRow, DocPage, DocSheet, Group, Msg, SelectField, SmallBtn, TextArea, TextField } from '../../ui/ground/Form';
import { LoadError, Skeleton } from '../../ui/Page';
import { formatWhen } from '../citizen/format';
import { useCommunities } from '../../lib/community';
import type { CommunityImageAssessment } from '../../lib/assessmentPresentation';
import { PhotoLibrary } from './PhotoLibrary';
import { ModerationMedia, type ModerationImage } from './ModerationMedia';

/*
 * Notices, as a flat board like the queue. What waits on a person comes first (urgent alerts that went out without a second person, notices waiting for approval,
 * community posts held or flagged), then what is live, then drafts and history. Writing a notice is one action at the top. Photo library and chat rooms are rare jobs and sit at the end.
 */
type NoticeRow = { urgent?: boolean; reviewed_at?: string | null; review_decision?: string | null; review_note?: string | null; incident_id?: number | null; id: number; title: string; body: string; severity: 'info' | 'advisory' | 'warning'; regions: string[]; status: 'draft' | 'pending_approval' | 'published' | 'withdrawn'; author_id: number; starts_at: string; expires_at: string; return_reason: string | null; expired: boolean };
type QueueItem = { id: number; reason: string; kind: string; held: boolean; content: string | null; author_id: number | null; author_name: string | null; author_prior_removals: number; open_reports: number; severity: 'high' | 'held' | 'normal'; image?: ModerationImage | null; community_image_assessment?: CommunityImageAssessment | null };
type Room = { region: string; slow_mode_seconds: number; frozen: boolean; retention_days: number | null };

/** One thing in a list: a small word for its kind, then its content. */
function Item({ label, children }: { label: string; children: ReactNode }) {
  return <li><p className="what"><b>{label}</b></p>{children}</li>;
}

export function NoticesPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const communities = useCommunities();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ['notice-admin'], queryFn: () => api<{ items: NoticeRow[] }>('/api/notices?limit=100') });
  const posts = useQuery({ queryKey: ['mod-queue'], queryFn: () => api<{ items: QueueItem[] }>('/api/community/moderation/queue'), refetchInterval: 60_000 });
  const [problem, setProblem] = useState(''); const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(false); const [earlier, setEarlier] = useState(false);
  const [reasonFor, setReasonFor] = useState<{ id: number; kind: 'return' | 'withdraw' } | null>(null); const [reason, setReason] = useState('');
  const [concern, setConcern] = useState<{ id: number; note: string } | null>(null);
  const canApprove = user?.role === 'admin' || user?.role === 'incident_commander';
  const items = list.data?.items ?? [];
  const urgent = items.filter(item => item.urgent && !item.reviewed_at && item.status === 'published');
  const pending = items.filter(item => item.status === 'pending_approval');
  const live = items.filter(item => item.status === 'published' && !item.expired);
  const drafts = items.filter(item => item.status === 'draft');
  const history = items.filter(item => item.status === 'withdrawn' || (item.status === 'published' && item.expired));
  const waiting = urgent.length + pending.length + (posts.data?.items.length ?? 0);
  const regionNames = (item: NoticeRow) => (communities.data?.items ?? []).filter(c => item.regions.includes(c.state)).map(c => c.name).join(', ') || item.regions.join(', ');

  async function act(action: () => Promise<unknown>, done: string, keys: string[] = ['notice-admin']) {
    setBusy(true); setProblem(''); setMessage('');
    try { await action(); setMessage(done); await Promise.all(keys.map(key => queryClient.invalidateQueries({ queryKey: [key] }))); return true; }
    catch (error) { setProblem(error instanceof ApiError ? error.detail : t('ops.failed', 'That was not saved. Try again.')); return false; }
    finally { setBusy(false); }
  }
  const reasonForm = (item: NoticeRow) => reasonFor?.id === item.id && (
    <div className="fgrid"><TextField label={t('ops.reason', 'Reason')} value={reason} onChange={event => setReason(event.target.value)} />
      <div className="rowacts"><SmallBtn pri disabled={busy || reason.trim().length < 3} onClick={() => void act(() => api(`/api/notices/${item.id}/${reasonFor.kind}`, { method: 'POST', json: { reason: reason.trim() } }), reasonFor.kind === 'return' ? t('ops.notices.returned_ok', 'Returned to the author.') : t('ops.notices.withdrawn', 'Withdrawn.')).then(() => { setReasonFor(null); setReason(''); })}>{t('ops.confirm', 'Confirm')}</SmallBtn>
        <SmallBtn onClick={() => setReasonFor(null)}>{t('citizen.community.cancel', 'Cancel')}</SmallBtn></div></div>);

  return (
    <DocPage intro={t('ops.notices.subtitle', 'Official notices for the public, and the community.')}>
      <div className="rowacts"><SmallBtn pri={!writing} aria-expanded={writing} onClick={() => setWriting(value => !value)}>{t('ops.notices.write', 'Write a notice')}</SmallBtn></div>
      {message && <Msg kind="success">{message}</Msg>}
      {problem && <Msg kind="danger">{problem}</Msg>}
      {writing && <Compose busy={busy} onSaved={async (payload) => { const ok = await act(() => api('/api/notices', { method: 'POST', json: payload }), t('ops.notices.saved', 'Draft saved. Send it for approval when it is ready.')); if (ok) setWriting(false); return ok; }} />}
      <p className="docintro" role="status">{t('ops.n.summary', { count: waiting, defaultValue: '{{count}} waiting on a person' })}</p>

      {list.isError ? <LoadError message={t('ops.notices.load_error', 'Notices could not be loaded.')} onRetry={() => void list.refetch()} retryLabel={t('citizen.retry', 'Try again')} /> : list.isLoading ? <Skeleton lines={4} /> : (<>
        <DocSheet id="n-need" flush title={t('ops.n.need', 'Needs a person')} count={waiting} ask={t('ops.n.need_ask', 'Waiting on a decision.')}>
          {waiting === 0 && <p className="empty">{t('ops.n.need_empty', 'Nothing is waiting on you.')}</p>}
          <ul className="dlist">
            {urgent.map(item => (
              <Item key={`u${item.id}`} label={t('ops.n.kind.urgent', 'Urgent alert')}>
                <p className="big">{item.title}</p><p className="pre">{item.body}</p>
                <p className="sub">{t('ops.notices.urgent_hint', 'These were sent at once. Look at them now: say they are fine, or say what worries you. You cannot review your own.')}</p>
                <p className="sub">{regionNames(item)}{item.incident_id ? <> · <Link style={{ textDecoration: 'underline' }} to={`/ops/incidents/${item.incident_id}`}>#{item.incident_id}</Link></> : null}</p>
                {canApprove && item.author_id !== user?.id && (concern?.id === item.id ? (
                  <div className="fgrid"><TextArea label={t('ops.notices.concern', 'What is the concern?')} rows={2} maxLength={500} value={concern.note} onChange={event => setConcern({ id: item.id, note: event.target.value })} />
                    <div className="rowacts"><SmallBtn pri disabled={busy || concern.note.trim().length < 5} onClick={() => void act(() => api(`/api/notices/${item.id}/review`, { method: 'POST', json: { decision: 'concern', note: concern.note.trim() } }), t('ops.notices.reviewed', 'Review saved.')).then(() => setConcern(null))}>{t('ops.notices.send_concern', 'Send my concern')}</SmallBtn>
                      <SmallBtn onClick={() => setConcern(null)}>{t('ops.cancel', 'Cancel')}</SmallBtn></div></div>
                ) : (
                  <div className="rowacts"><SmallBtn pri disabled={busy} onClick={() => void act(() => api(`/api/notices/${item.id}/review`, { method: 'POST', json: { decision: 'ok' } }), t('ops.notices.reviewed', 'Review saved.'))}>{t('ops.notices.fine', 'This is fine')}</SmallBtn>
                    <SmallBtn onClick={() => setConcern({ id: item.id, note: '' })}>{t('ops.notices.raise', 'I have a concern')}</SmallBtn></div>))}
              </Item>))}
            {pending.map(item => (
              <Item key={`p${item.id}`} label={t('ops.n.kind.approval', 'Needs approval')}>
                <p className="big">{item.title}</p><p className="pre">{item.body}</p>
                <p className="sub">{t(`citizen.severity.${item.severity}`, item.severity)} · {regionNames(item)} · {formatWhen(item.starts_at)} → {formatWhen(item.expires_at)}</p>
                {item.status === 'pending_approval' && canApprove && item.author_id !== user?.id && <div className="rowacts"><SmallBtn pri disabled={busy} onClick={() => void act(() => api(`/api/notices/${item.id}/approve`, { method: 'POST', json: {} }), t('ops.notices.approved', 'Published.'))}>{t('ops.notices.approve', 'Approve and publish')}</SmallBtn><SmallBtn onClick={() => setReasonFor({ id: item.id, kind: 'return' })}>{t('ops.notices.return', 'Return with a reason')}</SmallBtn></div>}
                {item.author_id === user?.id && <p className="sub">{t('ops.notices.wait_second', 'Waiting for a second person to approve. You cannot approve your own notice.')}</p>}
                {reasonForm(item)}
              </Item>))}
          </ul>
          <Moderation queue={posts.data?.items} loading={posts.isLoading} error={posts.isError} reload={() => void posts.refetch()} />
        </DocSheet>

        <DocSheet id="n-live" flush title={t('ops.n.live', 'Live now')} count={live.length} ask={t('ops.n.live_ask', 'Public right now.')}>
          {live.length === 0 ? <p className="empty">{t('ops.n.live_empty', 'No notice is live.')}</p> : <ul className="dlist">{live.map(item => (
            <Item key={item.id} label={t(`citizen.severity.${item.severity}`, item.severity)}>
              <p className="big">{item.title}</p><p className="pre">{item.body}</p>
              <p className="sub">{regionNames(item)} · {t('ops.n.until', { when: formatWhen(item.expires_at), defaultValue: 'until {{when}}' })}</p>
              <div className="rowacts"><SmallBtn onClick={() => setReasonFor({ id: item.id, kind: 'withdraw' })}>{t('ops.notices.withdraw', 'Withdraw')}</SmallBtn></div>
              {reasonForm(item)}
            </Item>))}</ul>}
        </DocSheet>

        {drafts.length > 0 && <DocSheet id="n-drafts" flush title={t('ops.n.drafts', 'Drafts')} count={drafts.length} ask={t('ops.n.drafts_ask', 'Written, not yet sent for approval.')}>
          <ul className="dlist">{drafts.map(item => (
            <Item key={item.id} label={t('ops.notice_status.draft', 'draft')}>
              <p className="big">{item.title}</p><p className="pre">{item.body}</p>
              {item.return_reason && <p><b>{t('ops.notices.returned', 'Returned for changes')}:</b> {item.return_reason}</p>}
              {item.author_id === user?.id && <div className="rowacts"><SmallBtn pri disabled={busy} onClick={() => void act(() => api(`/api/notices/${item.id}/submit`, { method: 'POST', json: {} }), t('ops.notices.submitted', 'Sent for approval.'))}>{t('ops.notices.submit', 'Send for approval')}</SmallBtn></div>}
            </Item>))}</ul>
        </DocSheet>}

        {history.length > 0 && <DocSheet id="n-earlier" flush title={t('ops.n.earlier', 'Earlier')} count={history.length} ask={t('ops.n.earlier_ask', 'Withdrawn or expired.')}>
          {earlier ? <ul className="dlist">{history.map(item => <Item key={item.id} label={item.expired ? t('ops.notices.expired', 'expired') : t('ops.notice_status.withdrawn', 'withdrawn')}><p className="big">{item.title}</p><p className="sub">{regionNames(item)} · {formatWhen(item.starts_at)} → {formatWhen(item.expires_at)}</p></Item>)}</ul>
            : <div className="dbody"><div className="rowacts"><SmallBtn onClick={() => setEarlier(true)}>{t('ops.n.show_earlier', 'Show earlier notices')}</SmallBtn></div></div>}
        </DocSheet>}
      </>)}

      <section className="docsheet">
        <details className="dsum"><summary>{t('ops.library.tab', 'Photo library')}</summary><div className="dsumbody"><PhotoLibrary /></div></details>
        <details className="dsum"><summary>{t('ops.rooms.tab', 'Chat rooms')}</summary><div className="dsumbody"><Rooms /></div></details>
      </section>
    </DocPage>
  );
}

function Compose({ busy, onSaved }: { busy: boolean; onSaved: (payload: Record<string, unknown>) => Promise<boolean> }) {
  const { t } = useTranslation();
  const communities = useCommunities();
  const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [severity, setSeverity] = useState('info'); const [regions, setRegions] = useState<string[]>([]); const [picked, setPicked] = useState<string[]>([]);
  const [startsAt, setStartsAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)); const [expiresAt, setExpiresAt] = useState('');
  const ready = title.trim() && body.trim() && regions.length > 0 && expiresAt;
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!ready) return;
    await onSaved({ title: title.trim(), body: body.trim(), severity, regions, starts_at: new Date(startsAt).toISOString(), expires_at: new Date(expiresAt).toISOString() });
  }
  return (
    <DocSheet title={t('ops.notices.write', 'Write a notice')} headingLevel={2}>
      <form onSubmit={event => void submit(event)} noValidate className="fgrid" aria-label={t('ops.notices.write', 'Write a notice')}>
        <TextField label={t('ops.notices.title', 'Title')} maxLength={120} value={title} onChange={event => setTitle(event.target.value)} />
        <TextArea label={t('ops.notices.body', 'What people should know')} rows={4} maxLength={1000} value={body} onChange={event => setBody(event.target.value)} hint={t('ops.notices.body_hint', 'Plain words. A second person approves it before the public sees it.')} />
        <div className="fgrid c3">
          <SelectField label={t('ops.notices.severity', 'Level')} value={severity} onChange={event => setSeverity(event.target.value)}><option value="info">{t('citizen.severity.info', 'Information')}</option><option value="advisory">{t('citizen.severity.advisory', 'Advisory')}</option><option value="warning">{t('citizen.severity.warning', 'Warning')}</option></SelectField>
          <TextField label={t('ops.notices.starts', 'Shows from')} type="datetime-local" value={startsAt} onChange={event => setStartsAt(event.target.value)} />
          <TextField label={t('ops.notices.expires', 'Shows until')} type="datetime-local" value={expiresAt} onChange={event => setExpiresAt(event.target.value)} />
        </div>
        <Group legend={t('ops.notices.regions', 'Who sees it')} row>{(communities.data?.items ?? []).map(c => <CheckRow key={c.slug} label={c.name} checked={picked.includes(c.slug)} onChange={event => { const next = event.target.checked ? [...picked, c.slug] : picked.filter(slug => slug !== c.slug); setPicked(next); setRegions([...new Set((communities.data?.items ?? []).filter(x => next.includes(x.slug)).map(x => x.state))]); }} />)}</Group>
        <div><Button type="submit" variant="primary" loading={busy} disabled={!ready}>{t('ops.notices.save_draft', 'Save draft')}</Button></div>
      </form>
    </DocSheet>
  );
}

function Moderation({ queue, loading, error, reload }: { queue?: QueueItem[]; loading: boolean; error: boolean; reload: () => void }) {
  const { t } = useTranslation();
  const [reasons, setReasons] = useState<Record<number, string>>({}); const [problem, setProblem] = useState(''); const [message, setMessage] = useState('');
  async function decide(item: QueueItem, action: 'approve' | 'remove' | 'dismiss') {
    const reason = (reasons[item.id] ?? '').trim();
    if (action !== 'dismiss' && reason.length < 3) { setProblem(t('ops.moderation.need_reason', 'Give a short reason (at least 3 characters).')); return; }
    try { await api(`/api/community/moderation/reports/${item.id}/resolve`, { method: 'POST', json: { action, reason: reason || 'Dismissed' } }); setProblem(''); setMessage(t('ops.moderation.done', 'Done.')); reload(); } catch (error) { setProblem(error instanceof ApiError ? error.detail : t('ops.failed', 'That was not saved. Try again.')); }
  }
  async function mute(item: QueueItem) {
    const reason = (reasons[item.id] ?? '').trim();
    if (!item.author_id || reason.length < 3) { setProblem(t('ops.moderation.need_reason', 'Give a short reason (at least 3 characters).')); return; }
    try { await api('/api/community/sanctions', { method: 'POST', json: { user_id: item.author_id, kind: 'mute', reason, hours: 24 } }); setProblem(''); setMessage(t('ops.moderation.muted', 'Muted for 24 hours.')); } catch (error) { setProblem(error instanceof ApiError ? error.detail : t('ops.failed', 'That was not saved. Try again.')); }
  }
  if (loading) return <div className="dbody"><Skeleton lines={2} /></div>;
  if (error) return <div className="dbody"><LoadError message={t('ops.moderation.load_error', 'The moderation queue could not be loaded.')} onRetry={reload} retryLabel={t('citizen.retry', 'Try again')} /></div>;
  if (!queue?.length && !message && !problem) return null;
  return (
    <div data-testid="moderation">
      {(message || problem) && <div className="dbody">{message && <Msg kind="success">{message}</Msg>}{problem && <Msg kind="danger">{problem}</Msg>}</div>}
      <ul className="dlist">
        {queue?.map(item => (
          <Item key={`m${item.id}`} label={item.severity === 'high' ? t('ops.moderation.high', 'Urgent') : item.held ? t('ops.moderation.held', 'Held for review') : t('ops.moderation.flagged', 'Flagged')}>
            <p className="sub">{item.reason} · {t('ops.moderation.reports', { count: item.open_reports, defaultValue: '{{count}} report(s)' })}</p>
            <p className="big pre">{item.content ?? t('ops.moderation.gone', '(already removed)')}</p>
            {item.image?.url && <ModerationMedia image={item.image} assessment={item.community_image_assessment} />}
            <p className="sub">{item.author_name ?? '—'} · {t('ops.moderation.prior', { count: item.author_prior_removals, defaultValue: '{{count}} earlier removal(s)' })}</p>
            <TextField label={t('ops.moderation.reason', 'Reason for your decision (the author sees it)')} value={reasons[item.id] ?? ''} onChange={event => setReasons(current => ({ ...current, [item.id]: event.target.value }))} />
            <div className="rowacts">
              {item.held && <SmallBtn pri onClick={() => void decide(item, 'approve')}>{t('ops.moderation.approve', 'Approve')}</SmallBtn>}
              <SmallBtn onClick={() => void decide(item, 'remove')}>{t('ops.moderation.remove', 'Remove')}</SmallBtn>
              {!item.held && <SmallBtn onClick={() => void decide(item, 'dismiss')}>{t('ops.moderation.dismiss', 'Dismiss report')}</SmallBtn>}
              {item.author_id && <SmallBtn onClick={() => void mute(item)}>{t('ops.moderation.mute', 'Mute author 24 h')}</SmallBtn>}
            </div>
          </Item>))}
      </ul>
    </div>
  );
}

function Rooms() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api<{ items: Room[] }>('/api/community/rooms') });
  const [problem, setProblem] = useState('');
  async function save(room: Room, change: Partial<Pick<Room, 'slow_mode_seconds' | 'frozen'>>) {
    try { await api(`/api/community/rooms/${encodeURIComponent(room.region)}`, { method: 'PATCH', json: change }); setProblem(''); await queryClient.invalidateQueries({ queryKey: ['rooms'] }); } catch (error) { setProblem(error instanceof ApiError ? error.detail : t('ops.failed', 'That was not saved. Try again.')); }
  }
  if (rooms.isLoading) return <Skeleton lines={3} />;
  if (rooms.isError) return <LoadError message={t('ops.rooms.load_error', 'Chat rooms could not be loaded.')} onRetry={() => void rooms.refetch()} retryLabel={t('citizen.retry', 'Try again')} />;
  return (
    <div>{problem && <Msg kind="danger">{problem}</Msg>}
      {!rooms.data?.items.length ? <p className="sub">{t('ops.rooms.none', 'No chat rooms yet. They appear when someone first writes in one.')}</p>
        : <ul className="dlist" style={{ margin: '0 -18px' }}>{rooms.data.items.map(room => (
          <li key={room.region}>
            <p className="big">{room.region}</p>
            <p className="sub">{room.frozen ? t('ops.rooms.frozen', 'Paused') : t('ops.rooms.open', 'Open')}{room.retention_days ? ` · ${t('ops.rooms.retention', { days: room.retention_days, defaultValue: 'kept {{days}} days' })}` : ''}</p>
            <SelectField label={t('ops.rooms.slow', 'Slow mode')} value={String(room.slow_mode_seconds)} onChange={event => void save(room, { slow_mode_seconds: Number(event.target.value) })}>{[0, 15, 30, 60, 120].map(seconds => <option key={seconds} value={seconds}>{seconds === 0 ? t('ops.rooms.off', 'Off') : `${seconds} s`}</option>)}</SelectField>
            <div className="rowacts"><SmallBtn pri={room.frozen} onClick={() => void save(room, { frozen: !room.frozen })}>{room.frozen ? t('ops.rooms.resume', 'Resume room') : t('ops.rooms.pause', 'Pause room')}</SmallBtn></div>
          </li>))}</ul>}
    </div>
  );
}
