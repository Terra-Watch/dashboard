import { useMyCommunity } from '../../../lib/community';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../../app/http';
import { Empty, Failed, Loading } from '../parts';
import { formatWhen } from '../format';

export type NoticeItem = { id: number; title: string; body: string; severity: 'info' | 'advisory' | 'warning'; expires_at: string; published_at: string | null };

/** Official notices: the filled "Official" chip, the severity in words (a warning also has a triangle), never colour alone. */
export function NoticeList({ items }: { items: NoticeItem[] }) {
  const { t } = useTranslation();
  return (
    <div>{items.map(item => (
      <article key={item.id} className={`cz-item ${item.severity}`}>
        <span className="cz-chip official">{t(`citizen.severity.${item.severity}`, item.severity)} · {t('citizen.community.official', 'Official')}</span>
        <h4>{item.title}</h4><p style={{ whiteSpace: 'pre-wrap' }}>{item.body}</p>
        <p className="when">{formatWhen(item.published_at)} · {t('citizen.near.until', 'until')} {formatWhen(item.expires_at)}</p>
      </article>))}</div>
  );
}

export function NoticesTab() {
  const { t } = useTranslation();
  const region = useMyCommunity().data?.community?.state ?? '';
  const notices = useQuery({ queryKey: ['notices', region], queryFn: () => api<{ items: NoticeItem[] }>(`/api/notices${region ? `?region=${region}` : ''}`) });
  if (notices.isLoading) return <div className="blk"><Loading /></div>;
  if (notices.isError) return <div className="blk"><Failed>{t('citizen.near.notices_error', 'Notices could not be loaded. Try again in a moment.')}</Failed></div>;
  if (!notices.data?.items.length) return <div className="blk"><Empty title={t('citizen.near.no_notices', 'No official notices for this area right now.')}>{t('citizen.near.no_notices_hint', 'Official notices appear here when the Control Room publishes them.')}</Empty></div>;
  return <div className="blk"><NoticeList items={notices.data.items} /></div>;
}
