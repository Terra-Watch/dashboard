import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CLOSE_REASONS, validateClosure, type CloseReason } from './closure';

type Props = { incidentId: number; busy: boolean; onConfirm: (reason: CloseReason, note: string) => void; onCancel: () => void };

export function CloseIncident({ incidentId, busy, onConfirm, onCancel }: Props) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<CloseReason | ''>('');
  const [note, setNote] = useState('');
  const problem = validateClosure(reason, note);
  return (
    <form data-testid="close-incident" aria-labelledby="close-title" className="dpanel" style={{ marginTop: 14 }}
      onSubmit={event => { event.preventDefault(); if (!problem && reason) onConfirm(reason, note); }}>
      <div className="blk">
        <h3 id="close-title">{t('ops.close.title', 'Close incident {{id}}', { id: incidentId })}</h3>
        <p className="lim" style={{ marginBottom: 10 }}>{t('ops.close.final', 'Closing is final. The reporter will see the reason.')}</p>
        <fieldset className="grp">
          <legend>{t('ops.close.reason', 'Reason')}</legend>
          {CLOSE_REASONS.map(item => (
            <label key={item.value} className="rad">
              <input type="radio" name="close-reason" value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)} />
              <span><b>{t(`ops.close.${item.value}`, item.label)}</b><small>{t(`ops.close.${item.value}_hint`, item.hint)}</small></span>
            </label>
          ))}
        </fieldset>
        <div className="fld">
          <label htmlFor="close-note" className="l">{t('ops.close.note', 'Note')} {reason === 'other' ? t('ops.close.required', '(required)') : t('ops.close.optional', '(optional)')}</label>
          <textarea id="close-note" value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={2000} />
        </div>
        <p data-testid="close-problem" role="status" className="lim" style={{ minHeight: 20 }}>{reason ? problem : ''}</p>
        <div className="btnrow">
          <button type="submit" disabled={busy || Boolean(problem)} className="btn pri dng">{busy ? t('ops.close.closing', 'Closing…') : t('ops.close.confirm', 'Close incident')}</button>
          <button type="button" disabled={busy} onClick={onCancel} className="btn">{t('ops.close.keep', 'Keep open')}</button>
        </div>
      </div>
    </form>
  );
}
