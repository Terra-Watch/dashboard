import * as Tabs from '@radix-ui/react-tabs';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ApiError, api } from '../../app/http';
import { Skeleton } from '../../ui/ground/Skeleton';
import { StateCard } from '../../ui/ground/StateCard';
import { ageText, RUNGS, rungOfStatus } from '../../ui/ladder';
import { stateName, formatWhen } from '../citizen/format';
import { AlertNearby } from '../incidents/AlertNearby';
import { CloseIncident } from '../incidents/CloseIncident';
import { IncidentActions } from '../incidents/IncidentActions';
import { EvidenceReview, type EvidenceImage } from '../incidents';
import { Msg, Panel, Pick, Press } from '../incidents/parts';
import { closeReasonLabel, closurePayload, type CloseReason } from '../incidents/closure';
import { ScenarioTab } from '../scenarios/ScenarioTab';
import { INCIDENTS_KEY, useOpsSettings, type Incident } from './useOps';

type Detail = Incident & { images: EvidenceImage[] };
type Assignment = { id: number; ranger_id: number; ranger_name: string; status: string; created_at: string; updated_at: string };
type Observation = { id: number; assignment_id: number; ranger_name: string; outcome: string; notes: string; observed_at: string };
type HistoryEntry = { action: string; occurred_at: string; user_id: number | null; metadata: Record<string, unknown> | null };

const NEXT: Record<string, string[]> = { reported: ['verified', 'closed'], verified: ['responding', 'contained', 'closed'], responding: ['contained', 'closed'], contained: ['responding', 'closed'], closed: [] };
const ACTION_WORDS: Record<string, string> = { incident_status_verified: 'Verified', incident_status_responding: 'Response started', incident_status_contained: 'Marked contained', incident_status_closed: 'Closed', incident_assigned: 'Officer assigned', incident_reassigned: 'Officer changed', assignment_accepted: 'Officer accepted', assignment_declined: 'Officer declined', assignment_in_progress: 'Officer began work', assignment_completed: 'Officer finished', ranger_verification_submitted: 'Field observation', citizen_report_created: 'Report received', incident_image_reviewed: 'Photo reviewed', scenario_note: 'Scenario saved for briefing', report_escalated: 'Report brought to the lead (no officer assigned)' };

export function OpsIncidentPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const incidentId = Number(id);
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: ['ops-incident', incidentId], queryFn: () => api<Detail>(`/api/incidents/${incidentId}`) });
  const field = useQuery({ queryKey: ['ops-field', incidentId], queryFn: () => api<{ assignments: Assignment[]; verifications: Observation[] }>(`/api/control-room/incidents/${incidentId}/assignments`) });
  const settings = useOpsSettings();
  const history = useQuery({ queryKey: ['ops-history', incidentId], queryFn: () => api<{ history: HistoryEntry[] }>(`/api/incidents/${incidentId}/history`) });
  const rangers = useQuery({ queryKey: ['ops-rangers'], queryFn: () => api<{ items: Array<{ id: number; name: string; home_state: string | null; community?: string | null }> }>('/api/control-room/rangers'), staleTime: 60_000 });
  const [problem, setProblem] = useState(''); const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false); const [closing, setClosing] = useState(false); const [ranger, setRanger] = useState('');

  const refresh = async () => { await Promise.all([detail.refetch(), field.refetch(), history.refetch(), queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY })]); };
  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true); setProblem(''); setMessage('');
    try { await action(); setMessage(done); await refresh(); return true; } catch (reason) { setProblem(reason instanceof ApiError ? reason.detail : t('ops.failed', 'That was not saved. Try again.')); return false; } finally { setBusy(false); }
  }
  const changeStatus = (status: string) => run(() => api(`/api/incidents/${incidentId}/status`, { method: 'PATCH', json: { status } }), t('ops.status_saved', 'Status changed.'));
  const close = async (reason: CloseReason, note: string) => { if (await run(() => api(`/api/incidents/${incidentId}/status`, { method: 'PATCH', json: closurePayload(reason, note) }), t('ops.closed_saved', 'Incident closed.'))) setClosing(false); };

  if (detail.isLoading) return <div className="dwrap dnarrow"><div className="dpanel"><Skeleton label={t('ops.loading', 'Loading the incident')} /></div></div>;
  if (detail.isError || !detail.data) return <div className="dwrap dnarrow"><StateCard title={t('ops.not_found', 'This incident could not be opened. It may be outside your regions.')} action={<Link className="btn pri" to="/ops/queue">{t('nav.queue')}</Link>} /></div>;
  const item = detail.data;
  const active = field.data?.assignments.find(a => ['assigned', 'accepted', 'in_progress'].includes(a.status));
  const rung = rungOfStatus(item.status);
  const scenario = settings.data?.scenario_enabled && item.latitude != null && item.longitude != null;

  return (
    <div className="dwrap dnarrow">
      <div className="dtop">
        <div>
          <Link to="/ops/queue" className="doclink">‹ {t('nav.queue')}</Link>
          <h2>{`${t('ops.incident', 'Incident')} #${item.id}`}</h2>
          <p>{`${item.community ? `${item.community} · ` : ''}${stateName(item.state)} · ${t('ops.reported', 'reported')} ${ageText(item.created_at)}`}</p>
        </div>
        <span className="lvchip" data-rung={rung}><i className={`qm ${rung}`} aria-hidden="true" /><b>{t(RUNGS[rung].labelKey)}</b></span>
      </div>
      {message && <Msg kind="success">{message}</Msg>}
      {problem && <Msg kind="danger">{problem}</Msg>}
      {item.status === 'closed' && <Msg kind="info" title={t('ops.closed_title', 'Closed')}>{closeReasonLabel(item.close_reason) || t('ops.closed_no_reason', 'No reason was recorded.')}</Msg>}

      <Tabs.Root defaultValue="summary">
        <Tabs.List aria-label={t('ops.incident', 'Incident')} className="tabs">
          {[['summary', t('ops.sec.summary', 'Summary')], ['evidence', `${t('ops.sec.evidence', 'Evidence')} (${item.images.length})`], ['field', `${t('ops.sec.field', 'Field')} (${field.data?.verifications.length ?? 0})`], ['timeline', t('ops.sec.timeline', 'Timeline')], ...(scenario ? [['scenario', t('ops.sec.scenario', 'Scenario')]] : [])].map(([value, label]) => <Tabs.Trigger key={value} value={value}>{label}</Tabs.Trigger>)}
        </Tabs.List>

        <Tabs.Content value="summary" className="dstack">
          <Panel title={t('ops.what_reported', 'What was reported')}>
            <p style={{ whiteSpace: 'pre-wrap', fontSize: 15 }}>{item.notes || t('ops.no_text', 'No description.')}</p>
            <dl className="kv" style={{ marginTop: 12 }}><dt>{t('ops.source', 'Source')}</dt><dd>{item.source}</dd><dt>{t('ops.place', 'Place')}</dt><dd>{item.latitude != null ? `${item.latitude.toFixed(5)}, ${item.longitude?.toFixed(5)}` : '—'}</dd><dt>{t('ops.seen', 'Seen')}</dt><dd>{formatWhen(item.observed_at ?? item.created_at)}</dd></dl>
          </Panel>
          {NEXT[item.status]?.length > 0 && (
            <Panel title={t('ops.decide', 'Decide')}>
              <div className="btnrow">
                {NEXT[item.status].filter(status => status !== 'closed').map(status => <Press key={status} pri loading={busy} onClick={() => void changeStatus(status)}>{t(`ops.to.${status}`, `Mark ${status}`)}</Press>)}
                <Press dng disabled={busy} onClick={() => setClosing(true)}>{t('ops.to.closed', 'Close incident…')}</Press>
              </div>
              {item.status === 'reported' && <p className="lim" style={{ marginTop: 8 }}>{t('ops.verify_hint', 'Verify only after you have checked the evidence. Nothing else changes this.')}</p>}
              {closing && <CloseIncident incidentId={item.id} busy={busy} onCancel={() => setClosing(false)} onConfirm={(reason, note) => void close(reason, note)} />}
            </Panel>)}
          {item.status !== 'closed' && <IncidentActions incidentId={item.id} onMerged={() => { void queryClient.invalidateQueries({ queryKey: ['ops-incident', incidentId] }); void queryClient.invalidateQueries({ queryKey: INCIDENTS_KEY }); }} />}
          {['verified', 'responding', 'contained'].includes(item.status) && <AlertNearby incidentId={item.id} images={item.images} />}
          {item.status !== 'closed' && (
            <Panel title={t('ops.assign', 'Field officer')}>
              {active ? <p><b>{active.ranger_name}</b> · {t(`field.status.${active.status}`, active.status)} · {ageText(active.updated_at)}</p> : <p className="lim">{t('ops.no_officer', 'No officer is assigned.')}</p>}
              <div style={{ marginTop: 12 }}>
                <Pick label={active ? t('ops.change_officer', 'Change officer') : t('ops.choose_officer', 'Assign an officer')} value={ranger} onChange={event => setRanger(event.target.value)}><option value="">{t('citizen.report.choose', 'Choose')}</option>{rangers.data?.items.map(r => <option key={r.id} value={r.id}>{r.name}{r.community ? ` · ${r.community}` : r.home_state ? ` (${r.home_state})` : ''}</option>)}</Pick>
                <Press loading={busy} disabled={!ranger} onClick={() => void run(() => active ? api(`/api/control-room/incidents/${incidentId}/assignments/${active.id}`, { method: 'PATCH', json: { ranger_id: Number(ranger) } }) : api(`/api/control-room/incidents/${incidentId}/assignments`, { method: 'POST', json: { ranger_id: Number(ranger) } }), t('ops.assigned', 'Officer notified.')).then(() => setRanger(''))}>{active ? t('ops.reassign', 'Reassign') : t('ops.assign_button', 'Assign')}</Press>
              </div>
            </Panel>)}
        </Tabs.Content>

        <Tabs.Content value="evidence" className="dstack">
          {item.images.length ? item.images.map(image => <EvidenceReview key={image.id} incidentId={item.id} image={image} onUpdated={(updated: EvidenceImage) => { void queryClient.setQueryData(['ops-incident', incidentId], (current: Detail | undefined) => current && { ...current, images: current.images.map(existing => existing.id === updated.id ? { ...existing, ...updated } : existing) }); }} />) : <Panel><p className="lim">{t('ops.no_photos', 'No photos were sent with this report.')}</p></Panel>}
        </Tabs.Content>

        <Tabs.Content value="field" className="dstack">
          {field.isLoading ? <div className="dpanel"><Skeleton label={t('ops.loading_field', 'Loading field notes')} /></div> : !field.data?.verifications.length ? <Panel><p className="lim">{t('ops.no_obs', 'No field observations yet.')}</p></Panel>
            : <Panel title={t('ops.sec.field', 'Field')}><ul className="tl">{field.data.verifications.map(obs => <li key={obs.id}><i aria-hidden="true" /><div><b>{obs.ranger_name} · {t(`field.obs.${obs.outcome}`, obs.outcome)}</b><small>{formatWhen(obs.observed_at)}</small><p style={{ whiteSpace: 'pre-wrap' }}>{obs.notes}</p></div></li>)}</ul></Panel>}
          {field.data && field.data.assignments.length > 0 && <Panel title={t('ops.assignments', 'Assignments')}><ul className="tl">{field.data.assignments.map(a => <li key={a.id}><i aria-hidden="true" /><div>{a.ranger_name} · {t(`field.status.${a.status}`, a.status)}<small>{formatWhen(a.created_at)}</small></div></li>)}</ul></Panel>}
        </Tabs.Content>

        {scenario && (
          <Tabs.Content value="scenario">
            <ScenarioTab incidentId={item.id} lat={item.latitude!} lon={item.longitude!} staleMinutes={settings.data!.feed_stale_minutes} radii={settings.data!.exposure_radii_km} />
          </Tabs.Content>)}

        <Tabs.Content value="timeline">
          {history.isLoading ? <div className="dpanel"><Skeleton label={t('ops.loading_history', 'Loading the timeline')} /></div> : <Panel title={t('ops.sec.timeline', 'Timeline')}><ol className="tl">{[...(history.data?.history ?? [])].reverse().map((entry, index) => (
            <li key={index}><i aria-hidden="true" /><div><b>{t(`ops.action.${entry.action}`, ACTION_WORDS[entry.action] ?? entry.action)}</b><small>{formatWhen(entry.occurred_at)}{entry.metadata && typeof entry.metadata.close_reason === 'string' ? ` · ${closeReasonLabel(entry.metadata.close_reason)}` : ''}</small>{entry.action === 'scenario_note' && typeof entry.metadata?.note === 'string' && entry.metadata.note && <p>{entry.metadata.note}</p>}</div></li>))}</ol></Panel>}
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
