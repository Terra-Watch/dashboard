import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DocPage, DocSheet, Msg, SegTabs, SelectField } from '../../ui/ground/Form';
import { Skeleton } from '../../ui/Page';
import { NewReportForm } from './NewReportForm';
import { ObservationForm, PhotoButton } from './ObservationForm';
import { TASKS_KEY, useTasks } from './useTasks';

/** Record (the centre tab): an observation or a photo for the task you are working on, or a new report. The tab bar names the screen; there is no page title. */
export function CapturePage() {
  const { t } = useTranslation();
  const tasks = useTasks();
  const queryClient = useQueryClient();
  const working = (tasks.data ?? []).filter(item => item.status !== 'assigned');
  const [chosen, setChosen] = useState<number | null>(null);
  const assignmentId = chosen ?? working[0]?.assignment_id ?? null;

  const [mode, setMode] = useState<'task' | 'new' | null>(null);
  const active = mode ?? (working.length ? 'task' : 'new');      // no task to record for: go straight to a new report

  return (
    <DocPage intro={active === 'task' ? t('field.capture.subtitle', 'Record an observation or a photo for the task you are working on.') : t('field.new.subtitle', 'Report something you found. It does not need a task.')}>
      {!tasks.isLoading && working.length > 0 && (
        <SegTabs fill label={t('nav.capture')} value={active} onChange={setMode}
          options={[{ id: 'task', label: t('field.capture.for_task', 'For my task') }, { id: 'new', label: t('field.capture.new', 'New report') }]} />)}
      {tasks.isLoading ? <Skeleton lines={3} /> : active === 'new' ? <NewReportForm /> : (
        <>
          {working.length > 1 && <DocSheet><SelectField label={t('field.capture.which', 'Which incident?')} value={String(assignmentId)} onChange={event => setChosen(Number(event.target.value))}>{working.map(item => <option key={item.assignment_id} value={item.assignment_id}>{t('field.incident', { id: item.incident_id, defaultValue: 'Incident {{id}}' })}</option>)}</SelectField></DocSheet>}
          {assignmentId && <>
            <DocSheet title={t('field.record', 'Record what you find')}><ObservationForm assignmentId={assignmentId} onSaved={() => void queryClient.invalidateQueries({ queryKey: TASKS_KEY })} /></DocSheet>
            <DocSheet title={t('field.photo.title', 'Photo')}><PhotoButton assignmentId={assignmentId} onDone={() => undefined} /></DocSheet>
          </>}
          <Msg kind="info">{t('field.capture.note', 'An observation goes to the Control Room. Only they change the incident.')}</Msg>
        </>)}
    </DocPage>
  );
}
