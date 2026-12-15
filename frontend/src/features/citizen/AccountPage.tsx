import * as Dialog from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ApiError, api } from '../../app/http';
import { signOut } from '../../app/session';
import { LightControl } from '../../ui/ground/LightControl';
import { Inbox, useUnread } from '../../ui/Inbox';
import { formatWhen } from './format';
import { Blk, Doc, Fld, Failed, Loading, Note, Panel } from './parts';

type Account = { id: number; name: string; email: string; created_at: string; consented_at: string | null };

export function AccountPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const account = useQuery({ queryKey: ['account'], queryFn: () => api<{ account: Account }>('/api/citizen/account') });
  const [exporting, setExporting] = useState(false);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteProblem, setDeleteProblem] = useState('');
  const [inbox, setInbox] = useState(false);
  const unread = useUnread();

  async function exportData() {
    setExporting(true); setProblem('');
    try {
      const data = await api('/api/citizen/account/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'terrawatch-my-data.json'; link.click(); URL.revokeObjectURL(url);
    } catch (reason) { setProblem(reason instanceof ApiError ? reason.detail : t('citizen.account.export_failed', 'Your data could not be exported.')); }
    finally { setExporting(false); }
  }

  async function deleteAccount() {
    setDeleting(true); setDeleteProblem('');
    try { await api('/api/citizen/account', { method: 'DELETE', json: { password } }); await signOut(); navigate('/', { replace: true }); }
    catch (reason) { setDeleteProblem(reason instanceof ApiError ? reason.detail : t('citizen.account.delete_failed', 'The account was not deleted.')); }
    finally { setDeleting(false); }
  }

  return (
    <Doc>
      <Panel label={t('citizen.account.profile', 'Your account')}>
        <Blk title={t('citizen.account.profile', 'Your account')}>
          {account.isLoading ? <Loading lines={2} /> : account.data ? (
            <dl className="kv2">
              <div><dt>{t('citizen.account.name', 'Name')}</dt><dd>{account.data.account.name}</dd></div>
              <div><dt>{t('auth.email')}</dt><dd>{account.data.account.email}</dd></div>
              <div><dt>{t('citizen.account.joined', 'Joined')}</dt><dd>{formatWhen(account.data.account.created_at)}</dd></div>
              <div><dt>{t('citizen.account.consent', 'Privacy notice accepted')}</dt><dd>{formatWhen(account.data.account.consented_at) || '—'}</dd></div>
            </dl>) : <Failed>{t('citizen.account.error', 'Your account details could not be loaded.')}{' '}<button type="button" className="cz-link" onClick={() => void signOut().then(() => navigate('/login', { replace: true }))}>{t('auth.sign_in_again', 'Sign out and sign in again')}</button></Failed>}
        </Blk>
        <Blk>
          <ul className="rows" style={{ margin: '-14px -18px' }}>
            <li><button type="button" className="row" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => setInbox(true)}><span className="nm">{t('citizen.account.notifications', 'Notifications')}</span><span />{unread > 0 ? <span className="ct" aria-hidden="true">{unread}</span> : <span />}</button></li>
          </ul>
        </Blk>
      </Panel>

      <Panel label={t('citizen.account.display', 'Light')}>
        <Blk title={t('citizen.account.display', 'Light')}><LightControl /></Blk>
      </Panel>

      <Panel label={t('citizen.account.privacy', 'Your data')}>
        <Blk title={t('citizen.account.privacy', 'Your data')}>
          <p>{t('citizen.account.privacy_body', 'You can download everything we hold about you, or close your account. Reports already handed to staff stay as safety records without your name.')}</p>
          {problem && <div style={{ marginTop: 10 }}><Note kind="danger">{problem}</Note></div>}
          <div className="acts" style={{ marginTop: 12 }}>
            <button type="button" className="btn" disabled={exporting} aria-busy={exporting || undefined} onClick={() => void exportData()}>{t('citizen.account.export', 'Download my data')}</button>
            <Dialog.Root open={open} onOpenChange={value => { setOpen(value); if (!value) { setPassword(''); setDeleteProblem(''); } }}>
              <Dialog.Trigger asChild><button type="button" className="btn">{t('citizen.account.delete', 'Close my account')}</button></Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="cz-scrim" />
                <Dialog.Content data-rq-app className="cz-dialog">
                  <Dialog.Title asChild><h2>{t('citizen.account.delete_title', 'Close your account?')}</h2></Dialog.Title>
                  <Dialog.Description>{t('citizen.account.delete_body', 'You will be signed out and cannot sign in again. Your posts and chat messages are removed. This cannot be undone.')}</Dialog.Description>
                  {deleteProblem && <Note kind="danger">{deleteProblem}</Note>}
                  <Fld label={t('citizen.account.confirm_password', 'Type your password to confirm')}><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></Fld>
                  <div className="acts">
                    <Dialog.Close asChild><button type="button" className="btn">{t('citizen.account.keep', 'Keep my account')}</button></Dialog.Close>
                    <button type="button" className="btn pri" disabled={deleting || !password} aria-busy={deleting || undefined} onClick={() => void deleteAccount()}>{t('citizen.account.delete_confirm', 'Close account')}</button>
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        </Blk>
      </Panel>

      <Panel>
        <Blk><button type="button" className="btn" onClick={() => void signOut().then(() => navigate('/', { replace: true }))}>{t('citizen.account.sign_out', 'Sign out')}</button></Blk>
      </Panel>
      <Inbox role="citizen" open={inbox} onOpenChange={setInbox} />
    </Doc>
  );
}
