// A task, read inside Around me (BUILD_SPEC.md 3.2; concept A L1103-1107): the bearing card, then Accept or Decline, then "Add what you saw" and "Add a photo".
// Behaviour is the old task page's: accept, decline only with a reason, observations with a retry key, finish needs one observation. An observation never changes the incident.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiError, api } from '../../app/http';
import { formatWhen } from '../citizen/format';
import { useTt } from '../forecast/tt';
import { Acts, Advisory, Block, Btn, Head, Lim } from '../../ui/ground/Reading';
import { Skeleton } from '../../ui/ground/Skeleton';
import { BearingCard, bearingLine } from './Bearing';
import { ObservationForm, PhotoButton } from './ObservationForm';
import type { Near } from './around';
import { TASKS_KEY, type Task } from './useTasks';

type Observation = { id: number; outcome: string; notes: string; observed_at: string };
const OUTCOME_WORDS: Record<string, string> = { confirmed: 'Fire confirmed', not_confirmed: 'No fire found', inconclusive: 'Could not tell' };
export const STATUS_WORDS: Record<Task['status'], string> = { assigned: 'Needs your answer', accepted: 'Accepted', in_progress: 'In progress' };

type Props = {
  task: Task; row: Near | null; climb: { up: number; down: number } | null; locateHint: string;
  /** Said under the place when satellite signals near the task were counted. */
  signalsLine?: string;
  onFinished: (message: string) => void;
};

export function TaskReading({ task, row, climb, locateHint, signalsLine, onFinished }: Props) {
  const tt = useTt();
  const queryClient = useQueryClient();
  const id = task.assignment_id;
  const working = task.status === 'accepted' || task.status === 'in_progress';
  const observations = useQuery({ queryKey: ['field-observations', id], queryFn: () => api<{ items: Observation[] }>(`/api/ranger/assignments/${id}/verifications`), enabled: working });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [reason, setReason] = useState('');
  const [form, setForm] = useState<'saw' | 'photo' | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  async function act(path: string, json?: unknown) {
    setBusy(true); setProblem('');
    try { await api(`/api/ranger/assignments/${id}/${path}`, { method: 'POST', json: json ?? {} }); await queryClient.invalidateQueries({ queryKey: TASKS_KEY }); return true; }
    catch (error) { setProblem(error instanceof ApiError ? error.detail : tt('field.act_failed', 'That was not saved. Check your signal and try again.')); return false; }
    finally { setBusy(false); }
  }
  const saved = () => { void queryClient.invalidateQueries({ queryKey: ['field-observations', id] }); void queryClient.invalidateQueries({ queryKey: TASKS_KEY }); };
  const hasPlace = task.latitude !== null && task.longitude !== null;
  const items = observations.data?.items ?? [];

  return (
    <>
      <Head eye={tt(`field.status.${task.status}`, STATUS_WORDS[task.status])} title={tt('field.incident', 'Incident {{id}}', { id: task.incident_id })}
        peek={row?.km != null && row.deg != null ? `${bearingLine(row.km, row.deg)}${climb ? ` · climb ${climb.up} m` : ''}` : `${task.source} · ${task.size}`}>
        {row?.km != null && row.deg != null ? <BearingCard km={row.km} deg={row.deg} climb={climb ?? undefined} /> : <p className="lim" style={{ marginTop: 12 }}>{hasPlace ? locateHint : tt('field.no_place', 'This incident has no location on record.')}</p>}
      </Head>
      <Block>
        {problem && <p className="note" role="alert">{problem}</p>}
        <p>{task.source} · {task.size}{hasPlace ? ` · ${task.latitude!.toFixed(5)}, ${task.longitude!.toFixed(5)}` : ''}</p>
        {task.notes && <p className="lim" style={{ whiteSpace: 'pre-wrap' }}>{tt('field.reporter_notes', 'Report')}: {task.notes}</p>}
        {signalsLine && <p className="lim">{signalsLine}</p>}
        {task.status === 'assigned'
          ? <div style={{ marginTop: 12 }}><Acts><button type="button" className="btn pri" disabled={busy} onClick={() => void act('decision', { decision: 'accepted' })}>{tt('field.accept', 'Accept')}</button><button type="button" className="btn" onClick={() => dialog.current?.showModal()}>{tt('field.decline', 'Decline')}</button></Acts></div>
          : <div style={{ marginTop: 12 }}>
              <Acts><Btn pri={form === 'saw'} onClick={() => setForm(form === 'saw' ? null : 'saw')}>{tt('field.add_saw', 'Add what you saw')}</Btn><Btn pri={form === 'photo'} onClick={() => setForm(form === 'photo' ? null : 'photo')}>{tt('field.add_photo', 'Add a photo')}</Btn></Acts>
              {hasPlace && <a className="btn" style={{ marginTop: 8 }} href={`geo:${task.latitude},${task.longitude}?q=${task.latitude},${task.longitude}`}>{tt('field.open_nav', 'Open in navigation app')}</a>}
            </div>}
      </Block>
      {working && form === 'saw' && <Block label={tt('field.record', 'Record what you find')}><ObservationForm assignmentId={id} onSaved={saved} /></Block>}
      {working && form === 'photo' && <Block label={tt('field.photo.title', 'Photo')}><PhotoButton assignmentId={id} onDone={() => undefined} /></Block>}
      {working && (
        <Block label={tt('field.my_obs', 'Your observations')}>
          {observations.isLoading ? <Skeleton /> : !items.length ? <Lim>{tt('field.no_obs', 'None yet. Record at least one before you finish.')}</Lim>
            : <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>{items.map(item => <li key={item.id}><b>{tt(`field.obs.${item.outcome}`, OUTCOME_WORDS[item.outcome] ?? item.outcome)}</b> <span className="lim">· {formatWhen(item.observed_at)}</span><p style={{ whiteSpace: 'pre-wrap', margin: '2px 0 0' }}>{item.notes}</p></li>)}</ul>}
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn" style={{ width: '100%' }} disabled={busy || !items.length} onClick={() => void act('complete').then(ok => ok && onFinished(tt('field.completed', 'Field work is complete. The Control Room has been told.')))}>{tt('field.complete', 'Finish field work')}</button>
            {!items.length && <p className="lim" style={{ marginTop: 6 }}>{tt('field.complete_needs', 'You can finish once you have recorded an observation.')}</p>}
          </div>
        </Block>)}
      <dialog ref={dialog} aria-label={tt('field.decline_title', 'Why can you not take this?')} className="areacard">
        <h3>{tt('field.decline_title', 'Why can you not take this?')}</h3>
        <p className="card-text">{tt('field.decline_body', 'The Control Room sees your reason and will assign someone else.')}</p>
        <label className="reason"><span>{tt('field.reason', 'Reason')}</span><textarea rows={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} /></label>
        <Acts>
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>{tt('field.keep', 'Keep it')}</button>
          <button type="button" className="btn pri" disabled={busy || reason.trim().length < 3} onClick={() => void act('decision', { decision: 'declined', reason: reason.trim() }).then(ok => { if (ok) { dialog.current?.close(); onFinished(tt('field.declined', 'You declined this task. The Control Room has been told.')); } })}>{tt('field.decline_confirm', 'Decline task')}</button>
        </Acts>
      </dialog>
      <Advisory>{tt('field.obs_note', 'An observation goes to the Control Room. Only they change the incident.')}</Advisory>
    </>
  );
}
