import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { presentAssessment, presentMediaIntegrity, type AssessmentTone } from '../../lib/assessmentPresentation';
import { REVIEW_OPTIONS, reviewPayload, reviewStatusLabel, validateReview, type EvidenceImage, type ReviewStatus } from './evidenceReviewTypes';
import { useEvidenceImage } from './useEvidenceImage';

export type { EvidenceImage, ReviewStatus };

// The tone is a mark with a shape and a fill, never a colour: advisory results are hatched, experimental ones dashed blue, no result is plain.
const TONE_MARK: Record<AssessmentTone, string> = { review_required: 'verified', advisory: 'responding', experimental: 'report', unavailable: 'contained', pending: 'contained', shadow: 'contained' };
const INTEGRITY_MARK: Record<string, string> = { NO_CONCERN_DETECTED: 'contained', POSSIBLE_SYNTHETIC: 'responding', POSSIBLE_EDITED: 'responding', POSSIBLE_REUSED: 'responding', INCONCLUSIVE: 'contained', NOT_ASSESSED: 'contained', UNAVAILABLE: 'contained' };

type Props = {
  incidentId: number;
  image: EvidenceImage;
  /** Called with the server's copy after a review is saved. */
  onUpdated: (image: EvidenceImage) => void;
};

/**
 * One evidence photo: the photo itself, the (advisory) automated result, and the person's review.
 * Saving a review records a judgement of the photo only. This component never changes an incident's status.
 */
export function EvidenceReview({ incidentId, image, onUpdated }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const { state, retry } = useEvidenceImage(incidentId, image.id);
  const [choice, setChoice] = useState<ReviewStatus | ''>('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const assessment = presentAssessment(image, t);
  const integrity = presentMediaIntegrity(image, t);
  const problem = validateReview(choice, note);
  const [publicBusy, setPublicBusy] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const publicState = image.public_state ?? 'none';

  async function rerun() {
    setRerunning(true); setError('');
    try { const result = await api<{ image: EvidenceImage }>(`/api/incidents/${incidentId}/images/${image.id}/reassess`, { method: 'POST' }); onUpdated({ ...image, ...result.image }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'The check could not be run again. Try again.'); }
    finally { setRerunning(false); }
  }

  async function setPublic(action: 'publish' | 'release' | 'withdraw') {
    setPublicBusy(true); setError('');
    try {
      const result = await api<{ public_state: string }>(`/api/incidents/${incidentId}/images/${image.id}/public`, { method: 'POST', body: JSON.stringify({ action }) });
      onUpdated({ ...image, public_state: result.public_state, public_hold_reason: null });
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The public view could not be changed. Try again.'); }
    finally { setPublicBusy(false); }
  }

  async function save() {
    if (problem || !choice || saving) return;
    setSaving(true); setError(''); setSaved('');
    try {
      const result = await api<{ image: EvidenceImage }>(`/api/incidents/${incidentId}/images/${image.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify(reviewPayload(choice, note)),
      });
      onUpdated(result.image);
      setSaved(`${t('ops.ev.saved', 'Saved')}: ${t(`ops.ev.status.${result.image.human_review_status}`, reviewStatusLabel(result.image.human_review_status))}.`);
      setChoice(''); setNote('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The review could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="dpanel" aria-labelledby={`${id}-title`} data-testid="evidence-card">
      <section className="blk">
        <h3 id={`${id}-title`} style={{ textTransform: 'none', letterSpacing: 0 }}>{image.original_filename}</h3>
        {state.status === 'loading' && <div className="skel h" role="status" aria-label={t('ops.ev.loading', 'Loading photo')} style={{ height: 192 }} />}
        {state.status === 'ready' && <img src={state.url} alt={t('ops.ev.alt', 'Photo submitted with report {{id}}: {{name}}', { id: incidentId, name: image.original_filename })} className="evimg" />}
        {state.status === 'error' && (
          <div role="alert">
            <p>{t('ops.ev.failed', 'The photo could not be loaded.')}</p>
            <button type="button" onClick={retry} className="btn" style={{ marginTop: 8 }}>{t('citizen.retry', 'Try again')}</button>
          </div>
        )}
      </section>

      <section className="blk" aria-label={t('ops.ev.auto', 'Automated check')} data-testid="assessment-box" data-tone={assessment.tone}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><i className={`qm ${TONE_MARK[assessment.tone]}`} aria-hidden="true" />{t('ops.ev.auto', 'Automated check')}<span style={{ marginLeft: 'auto', fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>{t('ops.ev.advisory_chip', 'Advisory · a person decides')}</span></h3>
        <p className="lim">{t('ops.ev.fire_smoke', 'Fire and smoke')}</p>
        <p className="act" data-testid="image-assessment"><span className="vh">{t('ops.ev.auto', 'Automated check')}: </span>{assessment.headline}{assessment.reason ? <span style={{ fontWeight: 400 }}> · {assessment.reason}</span> : null}</p>
        {assessment.experimentalOutput && <p className="lim" data-testid="experimental-output" style={{ fontVariantNumeric: 'tabular-nums' }}>{assessment.experimentalOutput}</p>}
        {assessment.detail && <p className="lim">{assessment.detail}</p>}
        {assessment.scores && (
          <div data-testid="assessment-scores" className="dgrid2" style={{ marginTop: 10 }}>
            {([['assess.flames', 'Flames visible', assessment.scores.flames], ['assess.smoke', 'Smoke visible', assessment.scores.smoke]] as const).map(([key, label, value]) => (
              <div key={key}>
                <p style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{t(key, label)}: </span><b>{value}</b></p>
                <div aria-hidden="true" className="metre"><i style={{ width: `${Math.min(100, Math.max(0, Number.parseInt(value, 10) || 0))}%` }} /></div>
              </div>))}
            {assessment.scoresNote && <p className="lim" style={{ gridColumn: '1 / -1' }}>{assessment.scoresNote}</p>}
          </div>
        )}
        {assessment.oodWarning && <p data-testid="assessment-ood" style={{ fontWeight: 600, marginTop: 8 }}>{assessment.oodWarning}</p>}
        {assessment.qualityWarnings.length > 0 && (
          <ul aria-label={t('assess.quality', 'Photo quality warnings')} data-testid="assessment-quality" style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 13.5 }}>{assessment.qualityWarnings.map(text => <li key={text}>{text}</li>)}</ul>
        )}
        {assessment.limitations.length > 0 && <ul data-testid="assessment-limitations" className="lim" style={{ margin: '8px 0 0', paddingLeft: 18 }}>{assessment.limitations.map(text => <li key={text}>{text}</li>)}</ul>}
        {assessment.reviewRequiredText && <p className="note" data-testid="review-required" style={{ fontWeight: 600 }}>{assessment.reviewRequiredText}</p>}
        <p className="lim" style={{ marginTop: 8 }}>{assessment.advisoryNote}</p>
      </section>

      <section className="blk" aria-label={integrity.title} data-testid="media-integrity" data-state={integrity.state}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><i className={`qm ${INTEGRITY_MARK[integrity.state] ?? 'contained'}`} aria-hidden="true" />{integrity.title}</h3>
        <p className="act" data-testid="media-integrity-label">{integrity.label}{integrity.caveat ? ` ${integrity.caveat}` : ''}</p>
        <p className="lim" data-testid="media-integrity-advisory">{integrity.advisoryLine}</p>
        <div className="btnrow"><button type="button" disabled={rerunning} onClick={() => void rerun()} className="btn">{rerunning ? t('ops.ev.rerunning', 'Running the check…') : t('ops.ev.rerun', 'Run the automated check again')}</button></div>
      </section>

      <section className="blk" aria-label={t('ops.ev.public', 'Public view')} data-testid="public-state" data-state={publicState}>
        <h3>{t('ops.ev.public', 'Public view')}</h3>
        <p>{publicState === 'visible' ? t('ops.ev.public_visible', 'Shown to the public, labelled unverified until you confirm the incident.')
          : publicState === 'held' ? `${t('ops.ev.public_held', 'Held back, not shown to the public.')} ${image.public_hold_reason ?? ''}`
          : publicState === 'withdrawn' ? t('ops.ev.public_withdrawn', 'Withdrawn. Not shown to the public.')
          : t('ops.ev.public_none', 'Not shown to the public.')}</p>
        <div className="btnrow">
          {publicState === 'held' && <button type="button" disabled={publicBusy} onClick={() => void setPublic('release')} className="btn pri">{t('ops.ev.public_release', 'Release to the public')}</button>}
          {(publicState === 'none' || publicState === 'withdrawn') && <button type="button" disabled={publicBusy} onClick={() => void setPublic('publish')} className="btn">{t('ops.ev.public_publish', 'Show this photo to the public')}</button>}
          {(publicState === 'visible' || publicState === 'held') && <button type="button" disabled={publicBusy} onClick={() => void setPublic('withdraw')} className="btn dng">{t('ops.ev.public_withdraw', 'Take down now')}</button>}
        </div>
      </section>

      <section className="blk">
        <p data-testid="current-review">
          <b>{t('ops.ev.current', 'Current review')}: </b>{t(`ops.ev.status.${image.human_review_status}`, reviewStatusLabel(image.human_review_status))}
          {image.human_reviewed_at ? ` · ${new Date(image.human_reviewed_at).toLocaleString()}` : ''}
          {image.human_reviewed_by ? ` · ${t('ops.ev.staff', 'staff')} #${image.human_reviewed_by}` : ''}
        </p>
        {image.human_review_note && <p className="lim">{t('ops.close.note', 'Note')}: {image.human_review_note}</p>}

        <fieldset className="grp" style={{ marginTop: 12 }}>
          <legend>{t('ops.ev.judge', 'Your judgement of this photo')}</legend>
          <p className="lim" style={{ marginBottom: 8 }}>{t('ops.ev.judge_note', 'This records your view of the photo only. It does not change the incident\'s status.')}</p>
          {REVIEW_OPTIONS.map(option => (
            <label key={option.value} className="rad">
              <input type="radio" name={`${id}-review`} value={option.value} checked={choice === option.value} onChange={() => setChoice(option.value)} />
              <span><b>{t(`ops.ev.opt.${option.value}`, option.label)}</b><small>{t(`ops.ev.opt.${option.value}_hint`, option.hint)}</small></span>
            </label>
          ))}
          <div className="fld" style={{ marginTop: 10 }}>
            <label htmlFor={`${id}-note`} className="l">{t('ops.close.note', 'Note')} {choice === 'POTENTIALLY_SYNTHETIC' ? t('ops.close.required', '(required)') : t('ops.close.optional', '(optional)')}</label>
            <textarea id={`${id}-note`} value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={2000} disabled={choice === 'NOT_REVIEWED'} />
          </div>
          <div className="btnrow" style={{ alignItems: 'center' }}>
            <button type="button" onClick={() => void save()} disabled={Boolean(problem) || saving} className="btn pri">{saving ? t('ops.ev.saving', 'Saving…') : t('ops.ev.save', 'Save review')}</button>
            {choice && problem && <span className="lim" data-testid="review-problem">{problem}</span>}
          </div>
          <div role="status" aria-live="polite" style={{ minHeight: 20, marginTop: 8, fontWeight: 600, fontSize: 13.5 }}>{saved}</div>
          {error && <div role="alert" style={{ fontWeight: 700, fontSize: 13.5 }}>{error}</div>}
        </fieldset>
      </section>
    </article>
  );
}
