import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../app/http';
import { pointWord } from '../fires/model';
import '../citizen/citizen.css';
import { NEWS_TYPE, fromMe, type NewsItem } from './eventFeed';

/** Official disaster alerts for rangers and citizens: the nearest first when the person has shared their place, else the newest. */
export function NearbyAlerts({ me }: { me?: { lat: number; lon: number } | null }) {
  const { t } = useTranslation();
  const news = useQuery({ queryKey: ['ops-news'], retry: false, staleTime: 15 * 60_000, queryFn: () => api<{ items: NewsItem[] }>('/api/ops/events/news') });
  const rows = (news.data?.items ?? []).map(item => ({ item, away: me ? fromMe(me, item) : null }));
  if (me) rows.sort((a, b) => a.away!.km - b.away!.km);
  const title = me ? t('alerts.near', 'Disaster alerts nearest to you') : t('alerts.latest', 'Latest disaster alerts in India');
  return <section aria-label={title}>
    <h3 className="lab" style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 700 }}>{title}</h3>
    {news.isError && <p role="status" className="cz-lim">{t('map.news_off', 'Disaster alerts are not available right now.')}</p>}
    {news.data && !rows.length && <p className="cz-lim">{t('alerts.none', 'No current alerts for India.')}</p>}
    <div>{rows.slice(0, 5).map(({ item, away }) => <article key={item.id} className="cz-item">
      <h4 style={{ marginTop: 0 }}>{item.title}</h4>
      <p className="cz-lim">{t(`map.news_type.${item.type}`, NEWS_TYPE[item.type])} · {t('map.alert_level', '{{level}} alert', { level: item.level })}{away && ` · ${t('alerts.away', 'centre {{km}} km {{dir}} of you', { km: away.km, dir: pointWord(away.dir, (k, fallback) => t(k, fallback)) })}`}</p>
      <a href={item.url} target="_blank" rel="noreferrer" className="cz-link">{t('map.news_source', 'Source: GDACS report')}</a>
    </article>)}</div>
  </section>;
}
