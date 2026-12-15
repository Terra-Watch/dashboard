import { PushToggle } from '../citizen/PushToggle';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../app/http';
import { useSession } from '../../app/session';
import { readOfflineQueue } from '../../lib/offlineQueue';
import { syncOfflineQueue } from '../../lib/offlineSync';
import { Button, DocPage, DocSheet, Msg } from '../../ui/ground/Form';
import { ProfileCard } from '../../ui/ProfileCard';
import { formatWhen } from '../citizen/format';

export function MePage() {
  const { t } = useTranslation();
  const { user } = useSession();
  const [queue, setQueue] = useState(readOfflineQueue);
  const [syncing, setSyncing] = useState(false);
  const contacts = useQuery({ queryKey: ['contacts'], queryFn: () => api<{ configured: boolean; items: Array<{ label: string; number: string }> }>('/api/public/contacts') });

  async function sync() { setSyncing(true); try { await syncOfflineQueue(); } finally { setQueue(readOfflineQueue()); setSyncing(false); } }

  return (
    <DocPage intro={user?.name}>
      <ProfileCard />
      <DocSheet title={t('staff.push.title', 'Alerts on this device')}><PushToggle staff /></DocSheet>
      <DocSheet title={t('field.me.sync', 'Waiting to send')}>
        {queue.length === 0 ? <p>{t('field.me.synced', 'Everything has been sent.')}</p> : (
          <>
            <Msg kind="warning">{t('field.me.waiting', { count: queue.length, defaultValue: '{{count}} item(s) are saved on this phone and have not been sent yet.' })}</Msg>
            <ul className="dlist" style={{ margin: '0 -18px' }}>{queue.map(item => <li key={item.timestamp + item.path}><p>{item.path.includes('verification') ? t('field.me.obs', 'Observation') : item.path.includes('reports') ? t('field.me.report', 'Report') : item.path} · {formatWhen(new Date(item.timestamp).toISOString())}</p></li>)}</ul>
            <div><Button variant="primary" onClick={() => void sync()} loading={syncing}>{t('field.me.send_now', 'Send now')}</Button></div>
          </>)}
      </DocSheet>
      <DocSheet title={t('field.me.contacts', 'Contacts')}>
        {contacts.data?.configured && contacts.data.items.length ? <ul className="rowacts">{contacts.data.items.map(item => <li key={item.label + item.number} style={{ listStyle: 'none' }}><a className="btn" style={{ textDecoration: 'none' }} href={`tel:${item.number.replace(/[^+0-9]/g, '')}`}>{item.label}: {item.number}</a></li>)}</ul> : <p className="lim">{t('citizen.near.no_contacts', 'No numbers have been set up for this service yet. In an emergency contact your local emergency services.')}</p>}
      </DocSheet>
    </DocPage>
  );
}
