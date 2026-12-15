import * as Dialog from '@radix-ui/react-dialog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from './ground/icons';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { api } from '../app/http';
import { Button } from './Button';
import { LogoLoader } from './Loading';
import { inboxTarget, kindLabel, type InboxItem } from './inboxTarget';
import type { ProductRole } from './nav';
import { ageText } from './ladder';

const KEY = ['inbox'] as const;

/** How many notifications are unread (the count on the account box and in the account menu). Same query as the list, so one request serves both. */
export function useUnread(): number {
  const inbox = useQuery({ queryKey: KEY, queryFn: () => api<{ items: InboxItem[]; unread: number }>('/api/inbox'), refetchInterval: 60_000, retry: false });
  return inbox.data?.unread ?? 0;
}

/** The person's own notifications, opened from the account menu. Opening one marks it read and goes to the thing it is about. */
export function Inbox({ role, open, onOpenChange }: { role: ProductRole; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState('');
  const inbox = useQuery({ queryKey: KEY, queryFn: () => api<{ items: InboxItem[]; unread: number }>('/api/inbox'), refetchInterval: 60_000, retry: false });
  const mark = useMutation({
    mutationFn: (body: { ids?: number[]; all?: boolean }) => api('/api/inbox/read', { method: 'POST', json: body }),
    onMutate: () => setActionError(''),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: KEY }),
    onError: () => setActionError(t('inbox.mark_error', 'That notification could not be marked read. Try again.')),
  });
  const unread = inbox.data?.unread ?? 0;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay forceMount className="rq-dialog-overlay fixed inset-0 z-40 bg-ink/40" />
        <Dialog.Content forceMount data-rq-app className="rq-dialog-content fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-control bg-surface text-ink shadow-xl outline-none" aria-describedby={undefined}>
          <div className="flex items-center justify-between gap-3 border-b border-line p-4">
            <Dialog.Title className="text-lg font-bold">{t('inbox.title', 'Notifications')}</Dialog.Title>
            <div className="flex items-center gap-2">
              {unread > 0 && <Button variant="secondary" loading={mark.isPending} onClick={() => mark.mutate({ all: true })}>{t('inbox.mark_all', 'Mark all read')}</Button>}
              <Dialog.Close aria-label={t('common.close', 'Close')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-rq border border-control hover:bg-surface-2"><Icon name="close" size={18} /></Dialog.Close>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2" aria-busy={inbox.isLoading || mark.isPending}>
            {inbox.isFetching && !inbox.isLoading && <p role="status" className="px-3 py-1 text-xs text-ink2">{t('inbox.updating', 'Updating notifications…')}</p>}
            {actionError && <div role="alert" className="m-1 rounded-rq border border-ink bg-raise p-3 text-sm">{actionError}</div>}
            {inbox.isLoading && <LogoLoader compact label={t('inbox.loading', 'Loading notifications…')} />}
            {inbox.isError && <div role="alert" className="space-y-2 p-3"><p>{t('inbox.error', 'Notifications could not be loaded.')}</p><button type="button" className="min-h-11 font-semibold underline" onClick={() => void inbox.refetch()}>{t('citizen.retry', 'Try again')}</button></div>}
            {inbox.data && !inbox.data.items.length && <p className="p-3 text-ink2">{t('inbox.empty', 'Nothing new.')}</p>}
            <ul className="space-y-1">
              {inbox.data?.items.map(item => {
                const target = inboxTarget(role, item);
                const body = (
                  <>
                    <span className="flex items-baseline justify-between gap-3"><strong>{item.read ? '' : <span className="sr-only">{t('inbox.unread', 'Unread')}: </span>}{t(`inbox.kind.${item.kind}`, kindLabel(item.kind))}</strong><span className="shrink-0 text-sm text-ink2">{ageText(item.created_at)}</span></span>
                    <span className="mt-0.5 block text-sm">{item.message}</span>
                  </>
                );
                const cls = `block w-full rounded-rq border p-3 text-left ${item.read ? 'border-line' : 'border-control bg-raise'}`;
                return (
                  <li key={item.id}>
                    {target
                      ? <Dialog.Close asChild><button type="button" disabled={mark.isPending} className={`${cls} hover:bg-surface-2 disabled:cursor-wait disabled:opacity-70`} onClick={() => { if (!item.read) mark.mutate({ ids: [item.id] }); navigate(target); }}>{body}</button></Dialog.Close>
                      : <div className={cls}>{body}{!item.read && <button type="button" disabled={mark.isPending} className="mt-1 min-h-11 text-sm font-semibold underline disabled:cursor-wait disabled:opacity-70" onClick={() => mark.mutate({ ids: [item.id] })}>{t('inbox.mark_read', 'Mark read')}</button>}</div>}
                  </li>
                );
              })}
            </ul>
          </div>
          {role === 'control_room' && <div className="border-t border-line p-3"><Dialog.Close asChild><button type="button" className="min-h-11 font-semibold underline" onClick={() => navigate('/ops/alert-rules')}>{t('inbox.rules', 'Choose what notifies me')}</button></Dialog.Close></div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
