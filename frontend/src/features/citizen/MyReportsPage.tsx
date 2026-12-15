import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../app/http';
import { rungOfStatus } from '../../ui/ladder';
import { OwnPhoto } from './OwnPhoto';
import { Doc, Empty, Failed, Head, Loading, Panel, Status } from './parts';
import { formatWhen, stateName } from './format';

type Row = { id: number; status: string; close_reason: string | null; state: string; created_at: string; updated_at: string; photo_count?: number; first_photo_id?: number | null };

export function MyReportsPage() {
  const { t } = useTranslation();
  const reports = useQuery({ queryKey: ['my-reports'], queryFn: () => api<{ items: Row[] }>('/api/citizen/reports'), refetchInterval: 30_000 });
  return (
    <Doc>
      <Panel>
        <Head title={t('nav.my_reports')} sub={t('citizen.reports.subtitle', 'Follow each report from received to closed.')} />
        {reports.isLoading ? <div className="blk"><Loading lines={4} /></div> : reports.isError ? <div className="blk"><Failed onRetry={() => void reports.refetch()}>{t('citizen.reports.error', 'Your reports could not be loaded.')}</Failed></div>
          : !reports.data?.items.length ? <div className="blk"><Empty title={t('citizen.reports.empty', 'You have not sent a report yet.')} action={<Link to="/citizen/report" className="btn pri inline">{t('nav.report')}</Link>}>{t('citizen.reports.empty_hint', 'Reports you send appear here with every step.')}</Empty></div>
          : <ul className="rows" style={{ margin: 0 }}>{reports.data.items.map(item => (
              <li key={item.id}><Link to={`/citizen/reports/${item.id}`} className="row" style={{ alignItems: 'start' }}>
                <span className="kmk" style={{ width: 48 }}>{item.first_photo_id ? <OwnPhoto reportId={item.id} imageId={item.first_photo_id} className="" /> : null}</span>
                <span className="nm">{t('citizen.reports.number', { id: item.id, defaultValue: 'Report {{id}}' })}<small>{stateName(item.state)} · {formatWhen(item.created_at)}</small><small>{item.photo_count ? t('citizen.reports.photos', { count: item.photo_count, defaultValue: '{{count}} photo(s) received' }) : t('citizen.reports.no_photos', 'No photo with this report')}</small></span>
                <span className="rt"><Status rung={rungOfStatus(item.status)} /></span>
              </Link></li>))}</ul>}
      </Panel>
    </Doc>
  );
}
