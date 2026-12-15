import { shrinkPhoto } from '../../lib/photo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { ApiError, api } from '../../app/http';
import { rungOfStatus } from '../../ui/ladder';
import { OwnPhoto } from './OwnPhoto';
import { Blk, Doc, Failed, Fld, Loading, Note, Panel, Status } from './parts';
import { formatWhen, stateName } from './format';

type Report = { id: number; status: string; close_reason: string | null; state: string; latitude: number; longitude: number; observed_at: string; created_at: string; evidence: Array<{ id: number; original_filename: string; waiting_for_check?: boolean; shared_for_research?: boolean }> };
type Event = { kind: string; at: string; close_reason?: string | null };

const REASONS: Record<string, string> = { resolved: 'The fire was dealt with.', false_alarm: 'It turned out not to be a fire.', duplicate: 'Another report already covered it.', unable_to_verify: 'Staff could not confirm it.', other: 'Closed by staff.' };

export function ReportDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState('');
  const state = (location.state ?? {}) as { sent?: boolean; photosTotal?: number; photosLeft?: number; photosRejected?: number };
  const report = useQuery({ queryKey: ['my-report', id], queryFn: () => api<{ report: Report }>(`/api/citizen/reports/${id}`), refetchInterval: query => (query.state.data?.report.status === 'closed' ? false : 15_000) });
  const questions = useQuery({ queryKey: ['my-report-questions', id], queryFn: () => api<{ items: Array<{ id: number; question: string; asked_at: string; answer: string | null }> }>(`/api/citizen/reports/${id}/questions`), refetchInterval: 20_000 });
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const timeline = useQuery({ queryKey: ['my-report-timeline', id], queryFn: () => api<{ items: Event[] }>(`/api/citizen/reports/${id}/timeline`) });

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    setUploading(true); setProblem('');
    try { const form = new FormData(); form.append('image', await shrinkPhoto(file)); await api(`/api/citizen/reports/${id}/evidence`, { method: 'POST', form }); await queryClient.invalidateQueries({ queryKey: ['my-report', id] }); }
    catch (reason) { setProblem(reason instanceof ApiError ? reason.detail : t('citizen.detail.photo_failed', 'The photo was not added. Try again.')); }
    finally { setUploading(false); }
  }

  if (report.isLoading) return <Doc><Panel><Blk><Loading lines={5} /></Blk></Panel></Doc>;
  if (report.isError || !report.data) return <Doc><Panel><Blk><Failed>{t('citizen.detail.missing', 'That report was not found.')} <Link className="cz-link" to="/citizen/reports">{t('nav.my_reports')}</Link></Failed></Blk></Panel></Doc>;
  const item = report.data.report;
  const rung = rungOfStatus(item.status);

  return (
    <Doc>
      <Panel>
        <div className="blk">
          <Link to="/citizen/reports" className="cz-link">‹ {t('nav.my_reports')}</Link>
          <h2 className="ttl" style={{ marginTop: 6 }}>{t('citizen.reports.number', { id: item.id, defaultValue: 'Report {{id}}' })}</h2>
          <p className="cz-lim" style={{ margin: '6px 0 8px' }}>{stateName(item.state)} · {formatWhen(item.created_at)}</p>
          <Status rung={rung} />
        </div>
        {state.sent && (
          <Blk>
            <Note kind="success" title={t('citizen.detail.received_title', { id: item.id, defaultValue: 'Report received. Reference #{{id}}' })}>
              {t('citizen.detail.sent', 'Staff will check it. You will see each step here.')}
              {' '}
              {!state.photosTotal ? t('citizen.detail.no_photos_sent', 'You sent no photo.')
                : t('citizen.detail.photos_up', { ok: item.evidence.length, total: state.photosTotal, defaultValue: '{{ok}} of {{total}} photo(s) uploaded.' })}
              {state.photosLeft ? ` ${t('citizen.detail.photos_waiting', { count: state.photosLeft, defaultValue: '{{count}} photo(s) are saved on your phone and will upload when you have signal.' })}` : ''}
              {state.photosRejected ? ` ${t('citizen.detail.photos_refused', { count: state.photosRejected, defaultValue: '{{count}} photo(s) were not accepted (wrong type or too large). Add them again below.' })}` : ''}
            </Note>
          </Blk>
        )}
        {item.status === 'closed' && <Blk><Note title={t('citizen.detail.closed', 'This report is closed')}>{REASONS[item.close_reason ?? 'other']}</Note></Blk>}
        {problem && <Blk><Note kind="danger">{problem}</Note></Blk>}
      </Panel>

      {questions.data?.items.length ? (
        <Panel label={t('citizen.detail.questions', 'Questions from officials')}>
          <Blk title={t('citizen.detail.questions', 'Questions from officials')}>
            <ul className="cz-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>{questions.data.items.map(q => (
              <li key={q.id}><p style={{ fontWeight: 600 }}>{q.question}</p>
                {q.answer ? <p className="cz-lim">{t('citizen.detail.you_answered', 'You answered')}: {q.answer}</p> : (
                  <div className="cz-stack" style={{ marginTop: 8 }}><Fld label={t('citizen.detail.your_answer', 'Your answer')}><textarea rows={2} maxLength={1000} value={answers[q.id] ?? ''} onChange={event => setAnswers(current => ({ ...current, [q.id]: event.target.value }))} /></Fld>
                    <button type="button" className="btn pri" disabled={!(answers[q.id] ?? '').trim()} onClick={() => void api(`/api/citizen/reports/${id}/questions/${q.id}/answer`, { method: 'POST', json: { answer: answers[q.id].trim() } }).then(() => queryClient.invalidateQueries({ queryKey: ['my-report-questions', id] })).catch(reason => setProblem(reason instanceof ApiError ? reason.detail : t('citizen.detail.answer_failed', 'Your answer was not sent. Try again.')))}>{t('citizen.detail.send_answer', 'Send my answer')}</button></div>)}
              </li>))}</ul>
          </Blk>
        </Panel>) : null}

      <Panel label={t('citizen.detail.what_happened', 'What has happened')}>
        <Blk title={t('citizen.detail.what_happened', 'What has happened')}>
          {timeline.isLoading ? <Loading /> : (
            <ol className="cz-steps">
              {timeline.data?.items.map((event, index) => (
                <li key={event.kind + event.at + index}>
                  <b>{event.kind === 'received' ? t('citizen.detail.received', 'Received') : <Status rung={rungOfStatus(event.kind)} />}</b>
                  <small>{formatWhen(event.at)}{event.kind === 'closed' && event.close_reason ? ` · ${REASONS[event.close_reason] ?? ''}` : ''}</small>
                </li>))}
            </ol>)}
        </Blk>
      </Panel>

      <Panel label={t('citizen.detail.photos', 'Photos')}>
        <Blk title={t('citizen.detail.photos', 'Photos')}>
          {item.evidence.length ? <ul className="cz-photos">{item.evidence.map(photo => <li key={photo.id} style={{ border: 0, background: 'none' }}><OwnPhoto reportId={item.id} imageId={photo.id} className="" />{photo.shared_for_research && <p className="cz-lim" style={{ marginTop: 4 }}>{t('citizen.photo.shared', 'You agreed to let TerraWatch keep this photo to improve its photo check.')} <button type="button" className="cz-link" onClick={() => void api(`/api/citizen/photos/${photo.id}/research`, { method: 'PUT', json: { allow: false } }).then(() => queryClient.invalidateQueries({ queryKey: ['my-report', id] }))}>{t('citizen.photo.take_back', 'Take this back')}</button></p>}{photo.waiting_for_check && <p className="cz-lim" style={{ marginTop: 4 }}>{t('citizen.photo.waiting', 'Officials will check this photo before others can see it.')}</p>}</li>)}</ul> : <p className="cz-lim">{t('citizen.detail.no_photos', 'No photos added.')}</p>}
          {item.status !== 'closed' && <><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={event => void addPhoto(event.target.files?.[0])} />
            <div style={{ marginTop: 12 }}><button type="button" className="btn" disabled={uploading} aria-busy={uploading || undefined} onClick={() => fileInput.current?.click()}>{t('citizen.report.add_photo', 'Add a photo')}</button></div></>}
        </Blk>
      </Panel>
    </Doc>
  );
}
