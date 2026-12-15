import { StationSetup } from './StationSetup';
import { SystemCheck } from './SystemCheck';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, api } from '../../app/http';
import { useSession } from '../../app/session';
import { Button, CheckRow, DocPage, DocSheet, Group, Msg, SelectField, SmallBtn, TextField } from '../../ui/ground/Form';
import { LoadError, Skeleton } from '../../ui/Page';
import { formatWhen } from '../citizen/format';
import { useCommunities, type Community } from '../../lib/community';

type Staff = { id: number; name: string; email: string; role: string; scopes: string[]; communities: string[]; created_at: string; deactivated_at: string | null };
type Invite = { id: number; email: string; role: string; scopes: string[]; community_slugs: string[]; expires_at: string };
type Req = { id: number; name: string; designation: string; department: string; email: string; state: string; reason: string; created_at: string };
type People = { staff: Staff[]; citizens: number; invites: Invite[]; requests: Req[] };
type Made = { link: string; emailed: boolean; email: string };

export const ROLE_LABEL: Record<string, string> = { admin: 'Administrator', incident_commander: 'Control Room lead', control_room_operator: 'Control Room operator', field_crew: 'Range Officer', range_officer: 'Range Officer', officer: 'Control Room (older role)', viewer: 'Viewer (older role)' };
const INVITE_ROLES = ['control_room_operator', 'incident_commander', 'field_crew', 'admin'];
const KEY = ['admin-people'] as const;

function CommunityPicker({ value, onChange, label, items }: { value: string[]; onChange: (next: string[]) => void; label: string; items: Community[] }) {
  return (
    <Group legend={label} row>
      <div className="rowacts" style={{ width: '100%' }}>
        <SmallBtn onClick={() => onChange(items.map(c => c.slug))}>All communities</SmallBtn>
        <SmallBtn onClick={() => onChange([])}>Clear</SmallBtn>
      </div>
      {items.map(c => <CheckRow key={c.slug} label={c.name} checked={value.includes(c.slug)} onChange={event => onChange(event.target.checked ? [...value, c.slug] : value.filter(x => x !== c.slug))} />)}
    </Group>
  );
}

export function AdminPage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const people = useQuery({ queryKey: KEY, queryFn: () => api<People>('/api/admin/people'), enabled: user?.role === 'admin' });
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
  const [picked, setPicked] = useState<string[]>([]); const communities = useCommunities(); const list = communities.data?.items ?? []; const nameOf = (slug: string) => list.find(c => c.slug === slug)?.name ?? slug;
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState('');
  const [reset, setReset] = useState<{ id: number; link: string } | null>(null);
  const [editing, setEditing] = useState<{ id: number; communities: string[] } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  const fail = (reason: unknown) => setError(reason instanceof ApiError ? reason.detail : t('auth.network'));

  const invite = useMutation({
    mutationFn: () => api<Made>('/api/auth/invites', { method: 'POST', json: { email: email.trim(), role, communities: picked } }),
    onSuccess: result => { setMade(result); setEmail(''); setRole(''); setPicked([]); setError(''); void refresh(); }, onError: fail,
  });
  const act = useMutation({ mutationFn: (request: () => Promise<unknown>) => request(), onSuccess: () => { setError(''); void refresh(); }, onError: fail });

  if (user?.role !== 'admin') return <DocPage><DocSheet title={t('ops.admin.only', 'This page is for administrators.')}><p><Link style={{ textDecoration: 'underline', fontWeight: 700 }} to="/ops/queue">{t('ops.back_queue', 'Back to the queue')}</Link></p></DocSheet></DocPage>;
  const submit = (event: FormEvent) => { event.preventDefault(); invite.mutate(); };
  const needsStates = role !== 'admin';

  return (
    <DocPage wide intro={t('ops.admin.sub', 'Who can sign in, and which communities they work in. People who leave are deactivated, not deleted, so their history stays.')}>
      {error && <Msg kind="danger">{error}</Msg>}

      <SystemCheck />
      <StationSetup />

      <DocSheet title={t('ops.admin.invite', 'Invite someone')}>
        <form onSubmit={submit} noValidate className="fgrid">
          <div className="fgrid c2">
            <TextField label={t('auth.email')} type="email" autoCapitalize="none" value={email} onChange={event => setEmail(event.target.value)} />
            <SelectField label={t('ops.admin.role', 'Role')} value={role} onChange={event => setRole(event.target.value)}>
              <option value="">{t('citizen.report.choose', 'Choose')}</option>{INVITE_ROLES.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
            </SelectField>
          </div>
          {needsStates && <CommunityPicker items={list} label={t('ops.admin.communities', 'Communities this person works in')} value={picked} onChange={setPicked} />}
          <div><Button type="submit" variant="primary" loading={invite.isPending} disabled={!email.trim() || !role || (needsStates && !picked.length)}>{t('ops.admin.send_invite', 'Create invitation')}</Button></div>
        </form>
        {made && (
          <Msg kind="success" title={made.emailed ? t('ops.admin.emailed', 'Invitation emailed to {{email}}.', { email: made.email }) : t('ops.admin.not_emailed', 'Email is not set up, so nothing was sent. Give this link to {{email}} yourself. It works once, for 7 days.', { email: made.email })}>
            <code className="codebox" data-testid="invite-link">{made.link.startsWith('http') ? made.link : `${window.location.origin}${made.link}`}</code>
          </Msg>)}
      </DocSheet>

      {people.isLoading && <Skeleton lines={5} />}
      {people.isError && <LoadError message={t('ops.admin.people_error', 'People and access data could not be loaded.')} onRetry={() => void people.refetch()} retryLabel={t('citizen.retry', 'Try again')} />}
      {people.data && (
        <>
          <DocSheet flush title={t('ops.admin.staff', 'Staff')} count={people.data.staff.length}>
            <div className="tblwrap">
              <table className="tbl">
                <caption className="vh">{t('ops.admin.staff', 'Staff')}</caption>
                <thead><tr><th scope="col">{t('citizen.account.name', 'Name')}</th><th scope="col">{t('profile.role', 'Role')}</th><th scope="col">{t('profile.areas', 'Communities')}</th><th scope="col"><span className="vh">Actions</span></th></tr></thead>
                <tbody>
                  {people.data.staff.map(person => (
                    <tr key={person.id}>
                      <td><strong>{person.name}</strong><small>{person.email}</small></td>
                      <td>{ROLE_LABEL[person.role] ?? person.role}{person.deactivated_at ? <small>{t('ops.admin.deactivated', 'deactivated')}</small> : null}</td>
                      <td>
                        {editing?.id === person.id
                          ? (<div className="fgrid"><CommunityPicker items={list} label={t('ops.admin.communities', 'Communities this person works in')} value={editing.communities} onChange={next => setEditing({ id: person.id, communities: next })} />
                            <div className="rowacts"><SmallBtn pri onClick={() => act.mutate(() => api(`/api/admin/people/${person.id}/communities`, { method: 'PUT', json: { communities: editing.communities } }).then(() => setEditing(null)))}>{t('common.save', 'Save')}</SmallBtn><SmallBtn onClick={() => setEditing(null)}>{t('common.cancel', 'Cancel')}</SmallBtn></div></div>)
                          : (person.communities.length ? person.communities.map(nameOf).join(', ') : t('ops.admin.no_communities', 'No communities'))}
                        {reset?.id === person.id && <Msg kind="info" className="mt-2"><code className="codebox">{reset.link}</code>{t('ops.admin.reset_note', 'Give this link to the person. It works once, for 24 hours.')}</Msg>}
                      </td>
                      <td>
                        {editing?.id !== person.id && (
                          <div className="rowacts">
                            {!person.deactivated_at && <SmallBtn onClick={() => setEditing({ id: person.id, communities: person.communities })}>{t('ops.admin.edit_communities', 'Change communities')}</SmallBtn>}
                            {!person.deactivated_at && <SmallBtn onClick={() => act.mutate(async () => { const r = await api<{ token: string }>('/api/auth/password-reset/admin-initiate', { method: 'POST', json: { user_id: person.id } }); setReset({ id: person.id, link: `${window.location.origin}/reset?token=${r.token}` }); })}>{t('ops.admin.reset', 'Make a password reset link')}</SmallBtn>}
                            {person.deactivated_at
                              ? <SmallBtn onClick={() => act.mutate(() => api(`/api/admin/people/${person.id}/reactivate`, { method: 'POST' }))}>{t('ops.admin.reactivate', 'Reactivate')}</SmallBtn>
                              : person.id !== user.id && <SmallBtn onClick={() => { if (window.confirm(t('ops.admin.confirm_off', 'Deactivate {{name}}? They are signed out and cannot sign in. Their history stays.', { name: person.name }))) act.mutate(() => api(`/api/admin/people/${person.id}/deactivate`, { method: 'POST' })); }}>{t('ops.admin.deactivate', 'Deactivate')}</SmallBtn>}
                          </div>)}
                      </td>
                    </tr>))}
                </tbody>
              </table>
            </div>
            <p className="lim" style={{ padding: '10px 18px 14px' }}>{t('ops.admin.citizens', '{{n}} citizen accounts (not listed).', { n: people.data.citizens })}</p>
          </DocSheet>

          {people.data.invites.length > 0 && (
            <DocSheet flush title={t('ops.admin.pending', 'Invitations waiting')} count={people.data.invites.length}>
              <ul className="dlist">{people.data.invites.map(i => <li key={i.id}><p className="big">{i.email}</p><p className="sub">{ROLE_LABEL[i.role] ?? i.role} · {i.community_slugs.map(nameOf).join(', ') || '—'} · {t('ops.admin.until', 'valid until')} {formatWhen(i.expires_at)}</p></li>)}</ul>
            </DocSheet>)}

          <DocSheet flush title={t('ops.admin.requests', 'Requests for access')} count={people.data.requests.length}>
            {!people.data.requests.length && <p className="empty">{t('ops.admin.no_requests', 'No open requests.')}</p>}
            <ul className="dlist">
              {people.data.requests.map(r => (
                <li key={r.id}>
                  <p className="big">{r.name}</p>
                  <p className="sub">{r.designation}, {r.department} · {list.filter(c => c.state === r.state).map(c => c.name).join(', ') || r.state}</p>
                  <p className="sub">{r.email} · {formatWhen(r.created_at)}</p>
                  <p className="pre">{r.reason}</p>
                  <div className="rowacts">
                    <SmallBtn pri onClick={() => { setEmail(r.email); setPicked(list.filter(c => c.state === r.state).map(c => c.slug)); window.scrollTo({ top: 0 }); document.getElementById('stage')?.scrollTo({ top: 0 }); }}>{t('ops.admin.prefill', 'Start an invitation')}</SmallBtn>
                    <SmallBtn onClick={() => act.mutate(() => api(`/api/admin/access-requests/${r.id}/handled`, { method: 'POST' }))}>{t('ops.admin.handled', 'Mark handled')}</SmallBtn>
                  </div>
                </li>))}
            </ul>
          </DocSheet>
        </>)}
    </DocPage>
  );
}
