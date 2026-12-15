import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../app/http';
import { useCommunities } from '../../lib/community';
import { DocPage, DocSheet, MarkChip, RowMark, type MarkKind } from '../../ui/ground/Form';
import { Row, Rows } from '../../ui/ground/Rows';
import { LoadError, Skeleton } from '../../ui/Page';
import { buildRoster, type FAssignment, type FIncident, type FRanger, type FieldRow } from './fieldModel';
import { ageParts } from './queueModel';
import { useIncidents, useOpsRegion } from './useOps';

/* The Field page: who is out, who has stopped answering, who is free (BUILD_SPEC.md section 3.1, Field teams). A document screen: rows grouped by what needs a person first.
   shortcut: no map with officer dots yet (no officer positions in this data); the roster is the screen. Add the map when positions exist. */
const MARK: Record<FieldRow['status'], MarkKind> = { assigned: 'unconf', accepted: 'filled', in_progress: 'filled' };
const STATUS_WORD: Record<FieldRow['status'], string> = { assigned: 'Asked', accepted: 'On the way', in_progress: 'On site' };
const COPY = {
  silent: { title: 'Not answering', ask: 'Asked, and no reply yet.', empty: 'Everyone who was asked has answered.' },
  ground: { title: 'On the ground', ask: 'Accepted, on the way or on site.', empty: 'Nobody is out right now.' },
  free: { title: 'Free', ask: 'No open assignment.', empty: 'Every officer has an assignment.' },
} as const;

export function OpsFieldPage() {
  const { t } = useTranslation();
  const region = useOpsRegion();
  const communities = useCommunities();
  const assignments = useQuery({ queryKey: ['ops-assignments'], queryFn: () => api<{ items: FAssignment[] }>('/api/control-room/assignments'), refetchInterval: 30_000 });
  const rangers = useQuery({ queryKey: ['ops-rangers'], queryFn: () => api<{ items: FRanger[] }>('/api/control-room/rangers'), staleTime: 60_000 });
  const incidents = useIncidents();
  const regionName = (communities.data?.items ?? []).find(c => c.slug === region)?.name ?? null;
  const roster = useMemo(() => buildRoster({ assignments: assignments.data?.items ?? [], rangers: rangers.data?.items ?? [], incidents: (incidents.data ?? []) as FIncident[], region, regionName }), [assignments.data, rangers.data, incidents.data, region, regionName]);
  const out = roster.ground.length + roster.silent.length;

  return (
    <DocPage intro={t('ops.f.subtitle', 'Who is out, who has stopped answering, who is free.')}>
      {assignments.isLoading ? <Skeleton lines={5} /> : assignments.isError ? <LoadError message={t('ops.field.error', 'Assignments could not be loaded.')} onRetry={() => void assignments.refetch()} retryLabel={t('citizen.retry', 'Try again')} /> : (<>
        <p className="docintro" role="status">{t('ops.f.summary', { out, silent: roster.silent.length, free: roster.free.length, defaultValue: '{{out}} out · {{silent}} not answering · {{free}} free' })}</p>
        {(['silent', 'ground'] as const).map(section => (
          <DocSheet key={section} id={`f-${section}`} flush title={t(`ops.f.${section}.title`, COPY[section].title)} count={roster[section].length} ask={t(`ops.f.${section}.ask`, COPY[section].ask)}>
            {roster[section].length === 0 ? <p className="empty">{t(`ops.f.${section}.empty`, COPY[section].empty)}</p> : (
              <Rows label={t(`ops.f.${section}.title`, COPY[section].title)}>{roster[section].map(row => <Person key={row.key} row={row} section={section} />)}</Rows>)}
          </DocSheet>))}
        <DocSheet id="f-free" flush title={t('ops.f.free.title', COPY.free.title)} count={roster.free.length} ask={t('ops.f.free.ask', COPY.free.ask)}>
          {roster.free.length === 0 ? <p className="empty">{t('ops.f.free.empty', COPY.free.empty)}</p> : (
            <ul className="rows">{roster.free.map(r => <li key={r.key}><div className="row static"><span className="kmk"><RowMark kind="open" /></span><span className="nm"><span>{r.officer}</span>{r.where && <small>{r.where}</small>}</span><span className="rt" /></div></li>)}</ul>)}
          <p className="lim" style={{ padding: '10px 18px 14px' }}>{t('ops.f.free_hint', 'To send someone, open an event in the')} <Link to="/ops/queue" style={{ fontWeight: 700, textDecoration: 'underline' }}>{t('nav.queue')}</Link>.</p>
        </DocSheet>
      </>)}
    </DocPage>
  );
}

function Person({ row, section }: { row: FieldRow; section: 'silent' | 'ground' }) {
  const { t } = useTranslation();
  const [n, unit] = ageParts(row.ageMin);
  const line = row.status === 'assigned' ? t('ops.f.t.asked', 'Asked, no reply yet.') : row.status === 'accepted' ? t('ops.f.t.accepted', 'Accepted, on the way.') : t('ops.f.t.on_site', 'On site.');
  const notes = row.observations > 0 ? ` · ${t('ops.f.notes', { count: row.observations, defaultValue: 'Notes recorded: {{count}}' })}` : '';
  return (
    <Row to={`/ops/incidents/${row.incidentId}`} mark={<RowMark kind={MARK[row.status]} />}
      name={<><span>{row.officer}</span> <MarkChip kind={MARK[row.status]}>{t(`ops.f.s.${row.status}`, STATUS_WORD[row.status])}</MarkChip></>}
      sub={<>{line}{notes}<span className="t2">{row.place}{row.community ? ` · ${row.community}` : ''}</span></>}
      strong={`${n} ${t(`ops.q.u.${unit}`, unit)}`}
      right={row.late ? (section === 'silent' ? t('ops.f.late_silent', 'No reply for a long time') : t('ops.f.late_quiet', 'No word for a long time')) : undefined} />
  );
}
