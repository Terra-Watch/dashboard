import { useMyCommunity } from '../../lib/community';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../app/http';
import { useSession } from '../../app/session';
import { EmergencyStrip } from '../../ui/EmergencyStrip';
import { rungOfStatus } from '../../ui/ladder';
import { NoticeList, type NoticeItem } from './community/NoticesTab';
import { formatWhen, stateName } from './format';
import { Blk, Doc, Panel, Status } from './parts';

type Row = { id: number; status: string; close_reason: string | null; state: string; created_at: string; updated_at: string };
type Post = { id: number; content: string | null; status: string; topic: string; created_at: string; author?: { name?: string } };

const snippet = (text: string | null) => { const value = (text ?? '').trim().replace(/\s+/g, ' '); return value.length > 140 ? `${value.slice(0, 137)}...` : value; };

/** The first screen after sign-in. One job: let a person report a fire in a few taps. Everything else is a short read below it. */
export function CitizenHome() {
  const { t } = useTranslation();
  const { user } = useSession();
  const reports = useQuery({ queryKey: ['my-reports'], queryFn: () => api<{ items: Row[] }>('/api/citizen/reports') });
  const region = useMyCommunity().data?.community?.state ?? '';
  const notices = useQuery({ queryKey: ['notices', region], queryFn: () => api<{ items: NoticeItem[] }>(`/api/notices${region ? `?region=${region}` : ''}`) });
  const posts = useQuery({ queryKey: ['community-posts', ''], queryFn: () => api<{ items: Post[] }>('/api/community/posts'), refetchInterval: 60_000 });
  const latest = reports.data?.items[0];
  const firstName = (user?.name ?? '').split(' ')[0];

  return (
    <Doc>
      <Panel>
        <Blk>
          <p className="eye">{firstName ? t('citizen.home.hello', { name: firstName, defaultValue: 'Hello, {{name}}' }) : t('citizen.home.hello_plain', 'Hello')}</p>
          <h2 className="ttl">{t('citizen.home.report_cta', 'See a fire? Report it')}</h2>
          <p className="cz-lim" style={{ margin: '6px 0 12px' }}>{t('citizen.home.report_sub', 'Take a photo, tap what you see. It takes about a minute.')}</p>
          <Link to="/citizen/report" className="btn pri">{t('citizen.report.title', 'Report a fire')}</Link>
        </Blk>
      </Panel>
      <EmergencyStrip />

      {latest && (
        <Panel label={t('citizen.home.latest', 'Your latest report')}>
          <Blk title={t('citizen.home.latest', 'Your latest report')}>
            <ul className="rows" style={{ margin: '0 -18px' }}><li><Link to={`/citizen/reports/${latest.id}`} className="row">
              <span className="kmk" /><span className="nm">{t('citizen.reports.number', { id: latest.id, defaultValue: 'Report {{id}}' })}<small>{stateName(latest.state)} · {formatWhen(latest.updated_at)}</small></span><span className="rt"><Status rung={rungOfStatus(latest.status)} /></span>
            </Link></li></ul>
            {(reports.data?.items.length ?? 0) > 1 && <Link to="/citizen/reports" className="cz-link">{t('citizen.home.all_reports', 'All my reports')}</Link>}
          </Blk>
        </Panel>
      )}

      {Boolean(notices.data?.items.length) && (
        <Panel label={t('citizen.home.notices', 'Official notices for your area')}>
          <Blk title={t('citizen.home.notices', 'Official notices for your area')}><NoticeList items={notices.data!.items.slice(0, 2)} /></Blk>
        </Panel>
      )}

      <Panel label={t('citizen.home.neighbours', 'From your neighbours')}>
        <Blk title={t('citizen.home.neighbours', 'From your neighbours')}>
          {posts.isLoading ? <p className="cz-lim">{t('citizen.home.loading', 'Loading')}</p>
            : !posts.data?.items.length ? <p>{t('citizen.home.no_posts', 'No posts yet. Ask a question or share a local tip.')}</p>
            : <ul className="rows" style={{ margin: '0 -18px' }}>{posts.data.items.slice(0, 3).map(post => (
                <li key={post.id}><Link to="/citizen/community" className="row"><span className="kmk" /><span className="nm" style={{ fontWeight: 500 }}>{snippet(post.content)}<small>{post.author?.name ? `${post.author.name} · ` : ''}{formatWhen(post.created_at)}</small></span><span className="rt" /></Link></li>))}</ul>}
          <div style={{ marginTop: 8 }}><Link to="/citizen/community" className="cz-link">{t('citizen.home.open_community', 'Open community')}</Link></div>
        </Blk>
      </Panel>

      <Panel>
        <Blk title={t('citizen.home.near', 'Fires and signals near me')}>
          <p>{t('citizen.home.near_sub', 'See official notices and verified fire areas around your place.')}</p>
          <div style={{ marginTop: 8 }}><Link to="/citizen/near-me" className="cz-link">{t('nav.near_me', 'Near me')}</Link></div>
        </Blk>
      </Panel>
    </Doc>
  );
}
