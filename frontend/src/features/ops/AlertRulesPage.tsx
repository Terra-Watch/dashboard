import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, api } from '../../app/http';
import { Button, DocPage, DocSheet, Msg, SelectField, TextField } from '../../ui/ground/Form';
import { LoadError, Skeleton } from '../../ui/Page';
import { useSession } from '../../app/session';
import { useCommunities } from '../../lib/community';

type Rule = { id: number; name: string; kind: string; enabled: boolean; state: string | null; severity: string; conditions: { min_size?: string; source?: string } | null };
const KEY = ['alert-rules'] as const;
const SIZES = ['small', 'medium', 'large'];

/** Choose which new reports tell you straight away. Matching reports appear in your notifications. */
export function AlertRulesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const needsState = user?.role !== 'admin';   // everyone else may only watch the states they cover
  const rules = useQuery({ queryKey: KEY, queryFn: () => api<Rule[]>('/api/alerts/rules') });
  const [name, setName] = useState('');
  const [state, setState] = useState(''); const communities = useCommunities(); const items = communities.data?.items ?? [];
  const [minSize, setMinSize] = useState('');
  const [severity, setSeverity] = useState('warning');
  const [error, setError] = useState('');
  const create = useMutation({
    mutationFn: () => api('/api/alerts/rules', { method: 'POST', json: { name: name.trim(), kind: 'incident', enabled: true, channel: 'in-app', state: items.find(c => c.slug === state)?.state ?? null, severity, conditions: minSize ? { min_size: minSize } : {} } }),
    onSuccess: () => { setName(''); setState(''); setMinSize(''); setError(''); void queryClient.invalidateQueries({ queryKey: KEY }); },
    onError: reason => setError(reason instanceof ApiError ? reason.detail : t('auth.network')),
  });
  const submit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) create.mutate(); };

  return (
    <DocPage intro={t('ops.rules.sub', 'Choose which new reports notify you. Alerts appear under the bell. Email and phone push are not part of this.')}>
      <div className="rowacts"><Link to="/ops/queue" className="tbtn">{t('ops.back_queue', 'Back to the queue')}</Link></div>
      {error && <Msg kind="danger">{error}</Msg>}
      <DocSheet title={t('ops.rules.new', 'New rule')}>
        <form onSubmit={submit} noValidate className="fgrid">
          <TextField label={t('ops.rules.name', 'Name')} value={name} maxLength={80} onChange={event => setName(event.target.value)} />
          <div className="fgrid c3">
            <SelectField label={t('ops.rules.community', 'Community')} value={state} onChange={event => setState(event.target.value)}>{!needsState && <option value="">{t('ops.rules.any_community', 'Any community I work in')}</option>}{needsState && <option value="">{t('citizen.report.choose', 'Choose')}</option>}{items.map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}</SelectField>
            <SelectField label={t('ops.rules.size', 'At least this size')} value={minSize} onChange={event => setMinSize(event.target.value)}><option value="">{t('ops.rules.any_size', 'Any size')}</option>{SIZES.map(s => <option key={s} value={s}>{t(`ops.log.size.${s}`, s)}</option>)}</SelectField>
            <SelectField label={t('ops.rules.severity', 'Importance')} value={severity} onChange={event => setSeverity(event.target.value)}>{['info', 'warning', 'critical'].map(s => <option key={s} value={s}>{t(`ops.rules.sev.${s}`, s)}</option>)}</SelectField>
          </div>
          <div><Button type="submit" variant="primary" loading={create.isPending} disabled={!name.trim() || (needsState && !state)}>{t('ops.rules.add', 'Add rule')}</Button></div>
        </form>
      </DocSheet>
      <DocSheet flush title={t('ops.rules.yours', 'Your rules')}>
        {rules.isLoading && <div className="dbody"><Skeleton lines={3} /></div>}
        {rules.isError && <div className="dbody"><LoadError message={t('ops.rules.error', 'Alert rules could not be loaded.')} onRetry={() => void rules.refetch()} retryLabel={t('citizen.retry', 'Try again')} /></div>}
        {rules.data && !rules.data.length && <p className="empty">{t('ops.rules.none', 'No rules yet. New reports reach you through the queue only.')}</p>}
        <ul className="dlist">{rules.data?.map(rule => <li key={rule.id}><p className="big">{rule.name}</p><p className="sub">{rule.state ? (items.filter(c => c.state === rule.state).map(c => c.name).join(', ') || rule.state) : t('ops.rules.any_community', 'Any community I work in')} · {rule.conditions?.min_size ? `${t('ops.rules.size', 'At least this size')}: ${rule.conditions.min_size}` : t('ops.rules.any_size', 'Any size')} · {rule.severity}</p></li>)}</ul>
      </DocSheet>
    </DocPage>
  );
}
