import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../app/http';
import { DocPage, DocSheet } from '../../ui/ground/Form';
import { Skeleton } from '../../ui/Page';
import { formatWhen } from '../citizen/format';

type NoticeItem = { id: number; title: string; body: string; severity: string; expires_at: string; published_at: string | null };

/** What the public was told, so an officer on the ground is never surprised by what a caller says. */
export function FieldNoticesPage() {
  const { t } = useTranslation();
  const notices = useQuery({ queryKey: ['field-notices'], queryFn: () => api<{ items: NoticeItem[] }>('/api/notices') });
  return (
    <DocPage>
      <DocSheet flush title={t('field.me.notices', 'What the public was told')}>
        {notices.isLoading ? <div className="dbody"><Skeleton lines={2} /></div> : !notices.data?.items.length ? <p className="empty">{t('field.me.no_notices', 'No official notices are active.')}</p>
          : <ul className="dlist">{notices.data.items.map(item => <li key={item.id}><p className="big">{item.title}</p><p className="pre">{item.body}</p><p className="sub">{formatWhen(item.published_at)}</p></li>)}</ul>}
      </DocSheet>
    </DocPage>
  );
}
