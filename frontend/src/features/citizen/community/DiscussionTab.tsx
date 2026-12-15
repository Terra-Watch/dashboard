import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError, api } from '../../../app/http';
import { useSession } from '../../../app/session';
import { LANGUAGES_FOR_POSTS, MAX_POST, REPORT_REASONS, TOPICS, canEdit, looksLikeEmergency, removalText, validatePost } from '../../community/communityLogic';
import { formatWhen } from '../format';
import { shrinkPhoto } from '../../../lib/photo';
import { usePhotoHints } from '../../../lib/usePhotoHints';
import { PhotoHint } from '../../../ui/PhotoHint';
import { LiveCamera } from '../LiveCamera';
import { PostPhoto } from './PostPhoto';
import { Empty, Failed, Fld, Loading, Note } from '../parts';

type Removed = { by?: string | null; reason?: string | null };
type Post = { image?: { url: string; mime: string; checked: 'automatic' | 'moderator' | null } | null; id: number; content: string | null; status: string; state?: string; created_at: string; edited_at?: string | null; topic: string; language: string; region?: string | null; verified: boolean; helpful_count: number; helpful_by_me: boolean; comments_count: number; badge?: string | null; author: { id?: number; name?: string }; removed?: Removed };
type Comment = { id: number; content: string | null; status: string; created_at: string; edited_at?: string | null; badge?: string | null; author: { id?: number; name?: string }; removed?: Removed };

const POSTS_KEY = ['community-posts'] as const;

export function DiscussionTab() {
  const { t } = useTranslation();
  const { user } = useSession();
  const [topic, setTopic] = useState('');
  const posts = useQuery({ queryKey: [...POSTS_KEY, topic], queryFn: () => api<{ items: Post[]; images_enabled?: boolean }>(`/api/community/posts${topic ? `?topic=${topic}` : ''}`), refetchInterval: 30_000 });
  const [notice, setNotice] = useState<{ kind: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [writing, setWriting] = useState(false);

  return (
    <div>
      <div className="blk cz-stack">
        {writing
          ? <Composer images={posts.data?.images_enabled === true} onDone={message => { setNotice(message); if (message.kind !== 'danger') setWriting(false); void posts.refetch(); }} />
          : <button type="button" onClick={() => setWriting(true)} className="btn pri">{t('citizen.v2.ask', 'Ask a question or share a local tip')}</button>}
        {notice && <Note kind={notice.kind}>{notice.text}</Note>}
        <Fld label={t('citizen.community.filter', 'Show')}>
          <select value={topic} onChange={event => setTopic(event.target.value)}>
            <option value="">{t('citizen.community.all_topics', 'All posts')}</option>
            {TOPICS.map(item => <option key={item.value} value={item.value}>{t(`citizen.topic.${item.value}`, item.label)}</option>)}
          </select>
        </Fld>
      </div>
      {posts.isLoading ? <div className="blk"><Loading lines={4} /></div> : posts.isError ? <div className="blk"><Failed onRetry={() => void posts.refetch()}>{t('citizen.community.error', 'The discussion could not be loaded.')}</Failed></div>
        : !posts.data?.items.length ? <div className="blk"><Empty title={t('citizen.community.empty', 'Be the first to ask a question.')}>{t('citizen.community.empty_hint', 'Questions and local tips from neighbours appear here.')}</Empty></div>
        : <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-label={t('citizen.community.discussion', 'Discussion')}>{posts.data.items.map(post => <li key={post.id}><PostCard post={post} userId={user?.id} onChanged={() => void posts.refetch()} onNotice={setNotice} /></li>)}</ul>}
    </div>
  );
}

function Composer({ images, onDone }: { images: boolean; onDone: (notice: { kind: 'success' | 'danger' | 'info'; text: string }) => void }) {
  const { t } = useTranslation();
  const [body, setBody] = useState(''); const [topic, setTopic] = useState('question'); const [language, setLanguage] = useState('en');
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null); const [camera, setCamera] = useState(false);
  const hints = usePhotoHints(photo ? [photo] : [])[0] ?? [];
  const problem = validatePost(body);
  const emergency = looksLikeEmergency(body);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (problem || busy) return; setBusy(true);
    try {
      const result = await api<{ post: { id: number; status: string }; message?: string }>('/api/community/posts', { method: 'POST', json: { content: body.trim(), topic, post_type: topic, language, } });
      let held = result.post.status === 'held'; let message = result.message; let photoProblem = '';
      if (photo) {
        try {
          const form = new FormData(); form.append('image', await shrinkPhoto(photo));
          const sent = await api<{ post_status: string; message?: string }>(`/api/community/posts/${result.post.id}/image`, { method: 'POST', form });
          held = held || sent.post_status === 'held'; message = sent.message ?? message;
        } catch (reason) { photoProblem = reason instanceof ApiError ? reason.detail : t('citizen.community.photo_failed', 'The photo was not added.'); }
      }
      setBody(''); setPhoto(null);
      onDone(photoProblem ? { kind: 'info', text: `${t('citizen.community.posted_no_photo', 'Your post is up, but')} ${photoProblem}` }
        : held ? { kind: 'info', text: message ?? t('citizen.community.held', 'A moderator will look at this before it appears.') } : { kind: 'success', text: t('citizen.community.published', 'Posted. Only signed-in members can see it.') });
    } catch (reason) { onDone({ kind: 'danger', text: reason instanceof ApiError ? reason.detail : t('citizen.community.post_failed', 'Your post was not published.') }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={event => void submit(event)} noValidate className="cz-stack" style={{ border: '1px solid var(--c-line2)', padding: 14 }}>
      <h2 className="ttl" style={{ fontSize: 17 }}>{t('citizen.community.write', 'Write a post')}</h2>
      <div className="cz-choices cols2">
        <Fld label={t('citizen.community.type', 'Type')}><select value={topic} onChange={event => setTopic(event.target.value)}>{TOPICS.map(item => <option key={item.value} value={item.value}>{t(`citizen.topic.${item.value}`, item.label)}</option>)}</select></Fld>
        <Fld label={t('citizen.community.language', 'Post language')}><select value={language} onChange={event => setLanguage(event.target.value)}>{LANGUAGES_FOR_POSTS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Fld>
      </div>
      <Fld label={t('citizen.community.post', 'Your post')} hint={t('citizen.community.no_contact', 'Do not share phone numbers, links or exact locations; such posts wait for a moderator.')}><textarea rows={4} value={body} onChange={event => setBody(event.target.value)} /></Fld>
      {images && (
        <div className="cz-stack">
          {camera && <LiveCamera onClose={() => setCamera(false)} onCapture={shot => { setPhoto(shot.file); setCamera(false); }} />}
          {photo ? <div className="cz-row"><span style={{ fontSize: 13 }}>{photo.name}</span><button type="button" className="cz-link" onClick={() => setPhoto(null)}>{t('citizen.community.remove_photo', 'Remove photo')}</button></div>
            : <button type="button" className="btn" onClick={() => setCamera(true)}>{t('citizen.community.add_photo', 'Take a photo (optional)')}</button>}
          <PhotoHint hints={hints} />
          <p className="cz-lim">{t('citizen.community.photo_note', 'The photo is taken with the camera here; there is no upload. Faces are blurred automatically before others see it.')}</p>
        </div>)}
      {emergency && <Note kind="warning" title={t('citizen.community.emergency_title', 'Is this an emergency?')}>{t('citizen.community.emergency', 'Nobody is told when you post here.')} <Link to="/citizen/report">{t('nav.report')}</Link></Note>}
      <div className="cz-row" style={{ justifyContent: 'space-between' }}><span className="cz-lim" style={{ fontWeight: body.length > MAX_POST ? 700 : 400 }} aria-live="polite">{body.length}/{MAX_POST}</span><button type="submit" className="btn pri" disabled={busy || Boolean(problem)}>{t('citizen.community.publish', 'Post')}</button></div>
    </form>
  );
}

function PostCard({ post, userId, onChanged, onNotice }: { post: Post; userId?: number; onChanged: () => void; onNotice: (n: { kind: 'success' | 'danger' | 'info'; text: string }) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false); const [draft, setDraft] = useState(post.content ?? '');
  const [reporting, setReporting] = useState(false); const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [open, setOpen] = useState(false);
  const mine = post.author?.id === userId;
  const run = async (action: () => Promise<unknown>, success?: string) => { try { await action(); if (success) onNotice({ kind: 'success', text: success }); onChanged(); } catch (error) { onNotice({ kind: 'danger', text: error instanceof ApiError ? error.detail : t('citizen.community.failed', 'That did not work. Try again.') }); } };
  if (post.removed) return <p className="cz-removed">{removalText(post.removed)}</p>;
  const badge = post.badge ? <span className="cz-chip official" style={{ marginLeft: 6 }}>{post.badge}</span> : null;
  return (
    <article className="cz-post">
      <p className="cz-chip neutral">{t(`citizen.topic.${post.topic}`, post.topic)}{post.region ? ` · ${post.region}` : ''}{post.topic === 'information' ? ` · ${t('citizen.community.unverified', 'not verified')}` : ''}{post.status === 'held' ? ` · ${t('citizen.community.waiting', 'waiting for a moderator')}` : ''}</p>
      {editing ? (
        <form className="cz-stack" style={{ marginTop: 8 }} onSubmit={event => { event.preventDefault(); void run(async () => { await api(`/api/community/posts/${post.id}`, { method: 'PATCH', json: { content: draft.trim() } }); setEditing(false); }, t('citizen.community.updated', 'Post updated.')); }}>
          <Fld label={t('citizen.community.edit', 'Edit post')}><textarea rows={3} value={draft} onChange={event => setDraft(event.target.value)} /></Fld>
          <div className="cz-row"><button type="submit" className="btn pri inline" disabled={Boolean(validatePost(draft))}>{t('citizen.community.save', 'Save')}</button><button type="button" className="btn inline" onClick={() => setEditing(false)}>{t('citizen.community.cancel', 'Cancel')}</button></div>
        </form>
      ) : <p className="body">{post.content}</p>}
      {post.image && <PostPhoto url={post.image.url} checked={post.image.checked} />}
      <p className="by">{post.author?.name || t('citizen.community.member', 'Member')}{badge} · {formatWhen(post.created_at)}{post.edited_at ? ` · ${t('citizen.community.edited', 'edited')}` : ''}</p>
      <div className="acts-row">
        <button type="button" className="cz-link" aria-pressed={post.helpful_by_me} onClick={() => void run(() => api(`/api/community/posts/${post.id}/helpful`, { method: 'POST', json: {} }))}>{t('citizen.community.helpful', 'Helpful')} {post.helpful_count > 0 && post.helpful_count}</button>
        <button type="button" className="cz-link" aria-expanded={open} onClick={() => setOpen(value => !value)}>{t('citizen.community.comments', { count: post.comments_count, defaultValue: '{{count}} comments' })}</button>
        {mine && canEdit({ author: post.author, created_at: post.created_at }, userId, Date.now()) && !editing && <button type="button" className="cz-link" onClick={() => { setDraft(post.content ?? ''); setEditing(true); }}>{t('citizen.community.edit_button', 'Edit')}</button>}
        {mine ? <button type="button" className="cz-link" onClick={() => { if (window.confirm(t('citizen.community.confirm_delete', 'Delete this post?'))) void run(() => api(`/api/community/posts/${post.id}`, { method: 'DELETE' }), t('citizen.community.deleted', 'Post deleted.')); }}>{t('citizen.community.delete', 'Delete')}</button>
          : <button type="button" className="cz-link" onClick={() => setReporting(value => !value)}>{t('citizen.community.report', 'Report')}</button>}
      </div>
      {reporting && (
        <form className="cz-row" style={{ marginTop: 8, alignItems: 'end' }} onSubmit={event => { event.preventDefault(); void run(async () => { await api(`/api/community/posts/${post.id}/report`, { method: 'POST', json: { reason } }); setReporting(false); }, t('citizen.community.reported', 'Thanks. A moderator will review it.')); }}>
          <Fld label={t('citizen.community.reason', 'Reason')}><select value={reason} onChange={event => setReason(event.target.value)}>{REPORT_REASONS.map(item => <option key={item}>{item}</option>)}</select></Fld>
          <button type="submit" className="btn inline">{t('citizen.community.send_report', 'Send report')}</button>
        </form>)}
      {open && <Comments postId={post.id} userId={userId} onNotice={onNotice} onCountChange={onChanged} />}
    </article>
  );
}

function Comments({ postId, userId, onNotice, onCountChange }: { postId: number; userId?: number; onNotice: (n: { kind: 'success' | 'danger' | 'info'; text: string }) => void; onCountChange: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const key = ['community-comments', postId];
  const comments = useQuery({ queryKey: key, queryFn: () => api<{ items: Comment[] }>(`/api/community/posts/${postId}/comments`) });
  const [text, setText] = useState('');
  async function add(event: FormEvent) {
    event.preventDefault(); if (!text.trim()) return;
    try { const result = await api<{ comment: { status: string }; message?: string }>(`/api/community/posts/${postId}/comments`, { method: 'POST', json: { content: text.trim() } }); setText(''); if (result.comment.status === 'held') onNotice({ kind: 'info', text: result.message ?? t('citizen.community.held', 'A moderator will look at this before it appears.') }); await queryClient.invalidateQueries({ queryKey: key }); onCountChange(); }
    catch (reason) { onNotice({ kind: 'danger', text: reason instanceof ApiError ? reason.detail : t('citizen.community.failed', 'That did not work. Try again.') }); }
  }
  return (
    <div className="cz-comments">
      {comments.isLoading ? <Loading lines={2} /> : !comments.data?.items.length ? <p className="cz-lim">{t('citizen.community.no_comments', 'No comments yet.')}</p>
        : <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>{comments.data.items.map(item => item.removed ? <li key={item.id} className="cz-lim">{removalText(item.removed)}</li> : (
          <li key={item.id}><strong>{item.author?.name || t('citizen.community.member', 'Member')}</strong>{item.badge ? <span className="cz-chip official" style={{ marginLeft: 6 }}>{item.badge}</span> : null} <small className="cz-lim">{formatWhen(item.created_at)}</small><br />{item.content}
            {item.author?.id === userId && <button type="button" className="cz-link" style={{ marginLeft: 8 }} onClick={() => { if (window.confirm(t('citizen.community.confirm_delete_comment', 'Delete this comment?'))) void api(`/api/community/comments/${item.id}`, { method: 'DELETE' }).then(() => queryClient.invalidateQueries({ queryKey: key })); }}>{t('citizen.community.delete', 'Delete')}</button>}</li>))}</ul>}
      <form onSubmit={event => void add(event)} className="cz-row" style={{ alignItems: 'end', flexWrap: 'nowrap' }}><div style={{ flex: 1 }}><Fld label={t('citizen.community.add_comment', 'Add a comment')}><input maxLength={1000} value={text} onChange={event => setText(event.target.value)} /></Fld></div><button type="submit" className="btn inline" disabled={!text.trim()}>{t('citizen.community.reply', 'Reply')}</button></form>
    </div>
  );
}
