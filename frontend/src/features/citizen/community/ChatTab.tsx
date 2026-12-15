import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, api } from '../../../app/http';
import { Fld, Loading, Note } from '../parts';
import { CHAT_MAX, looksLikeEmergency, nextPollDelay } from '../../community/communityLogic';
import { formatWhen } from '../format';

type Message = { id: number; content: string; status: string; created_at: string; badge?: string | null; author: { id?: number; name?: string } };
type Room = { region: string; slow_mode_seconds: number; frozen: boolean };

export function ChatTab({ room }: { room: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(0);
  const [hidden, setHidden] = useState(document.hidden);
  const [newCount, setNewCount] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSeen = useRef<number>(0);

  useEffect(() => { const onVisible = () => setHidden(document.hidden); document.addEventListener('visibilitychange', onVisible); return () => document.removeEventListener('visibilitychange', onVisible); }, []);
  const delay = nextPollDelay(failures, hidden);
  const chat = useQuery({
    queryKey: ['community-chat', room], refetchInterval: delay ?? false, retry: false,
    queryFn: async () => { try { const result = await api<{ items: Message[]; room: Room | null }>(`/api/community/chat?room=${encodeURIComponent(room)}`); setFailures(0); return result; } catch (error) { setFailures(count => count + 1); throw error; } },
  });
  const items = chat.data?.items ?? [];
  const settings = chat.data?.room;

  useEffect(() => {
    const newest = items[items.length - 1]?.id ?? 0;
    const el = listRef.current;
    const nearBottom = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (lastSeen.current && newest > lastSeen.current && !nearBottom) setNewCount(count => count + items.filter(item => item.id > lastSeen.current).length);
    else if (el) el.scrollTop = el.scrollHeight;
    lastSeen.current = newest;
  }, [items]);

  async function send(event: FormEvent) {
    event.preventDefault(); if (!text.trim() || busy) return;
    setBusy(true); setProblem(''); setInfo('');
    try {
      const result = await api<{ notice?: string }>(`/api/community/chat?room=${encodeURIComponent(room)}`, { method: 'POST', json: { content: text.trim() } });
      setText(''); if (result.notice) setInfo(result.notice);
      await queryClient.invalidateQueries({ queryKey: ['community-chat', room] });
    } catch (reason) { setProblem(reason instanceof ApiError ? reason.detail : t('citizen.chat.failed', 'Your message was not sent.')); }
    finally { setBusy(false); }
  }

  return (
    <div>
      {settings?.frozen && <div className="blk"><Note kind="warning">{t('citizen.chat.frozen', 'This room is paused by moderators. You can read it but not post.')}</Note></div>}
      {settings && settings.slow_mode_seconds > 0 && !settings.frozen && <div className="blk"><Note>{t('citizen.chat.slow', { seconds: settings.slow_mode_seconds, defaultValue: 'Slow mode: one message every {{seconds}} seconds.' })}</Note></div>}
      {failures > 0 && <div className="blk"><Note kind="warning">{t('citizen.chat.stale', 'Chat could not refresh. Showing the last messages; trying again.')}</Note></div>}
      <div style={{ position: 'relative', borderBottom: '1px solid var(--c-line)' }}>
        <div ref={listRef} role="log" aria-live="polite" aria-label={t('nav.community')} className="cz-log" onScroll={event => { const el = event.currentTarget; if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) setNewCount(0); }}>
          {chat.isLoading ? <Loading lines={4} /> : !items.length ? <p className="cz-lim">{t('citizen.chat.empty', 'No messages yet. Say hello.')}</p>
            : items.map(item => <p key={item.id}><strong>{item.author?.name || t('citizen.community.member', 'Member')}</strong>{item.badge ? <span className="cz-chip official" style={{ marginLeft: 6 }}>{item.badge}</span> : null} <small>{formatWhen(item.created_at)}</small><br />{item.content}</p>)}
        </div>
        {newCount > 0 && <button type="button" className="btn pri" style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', minHeight: 40 }} onClick={() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; setNewCount(0); }}>{t('citizen.chat.new', { count: newCount, defaultValue: '{{count}} new' })}</button>}
      </div>
      <form onSubmit={event => void send(event)} noValidate className="blk cz-stack">
        {problem && <Note kind="danger">{problem}</Note>}
        {info && <Note>{info}</Note>}
        {looksLikeEmergency(text) && <Note kind="warning" title={t('citizen.community.emergency_title', 'Is this an emergency?')}>{t('citizen.community.emergency', 'Nobody is told when you post here.')} <Link to="/citizen/report">{t('nav.report')}</Link></Note>}
        <div className="cz-row" style={{ alignItems: 'end', flexWrap: 'nowrap' }}><div style={{ flex: 1 }}><Fld label={t('citizen.chat.message', 'Message')}><input maxLength={CHAT_MAX} value={text} onChange={event => setText(event.target.value)} disabled={Boolean(settings?.frozen)} /></Fld></div><button type="submit" className="btn pri" disabled={busy || !text.trim() || Boolean(settings?.frozen)}>{t('citizen.chat.send', 'Send')}</button></div>
        <p className="cz-lim">{t('citizen.chat.note', 'Updates about every 15 seconds. This is not an emergency channel.')} {text.length}/{CHAT_MAX}</p>
      </form>
    </div>
  );
}
