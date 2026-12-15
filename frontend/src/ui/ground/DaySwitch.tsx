// Today / Tomorrow (BUILD_SPEC.md 2.5, concept A L103-109, L878-880). Dates are India dates and never another day's under either name.
import { useTranslation } from 'react-i18next';
import { dayMonth, shortDate, type DayChoice, type DayKey } from '../../features/forecast/model';

/** `value` is null while a Past example is shown: neither day is pressed. A day that is not issued stays enabled and says "not issued". */
export function DaySwitch({ choices, value, onChange, phone }: { choices: DayChoice[]; value: DayKey | null; onChange: (key: DayKey) => void; phone: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="seg" role="group" aria-label={t('forecast.day_pick', 'Which day')}>
      {choices.map(c => (
        <button key={c.key} type="button" aria-pressed={c.key === value} className={c.issued ? undefined : 'not-issued'} onClick={() => onChange(c.key)}>
          {c.key === 'today' ? t('forecast.day_today', 'Today') : t('forecast.day_tomorrow', 'Tomorrow')}
          <small>{c.issued ? (phone ? dayMonth(c.date) : shortDate(c.date)) : t('forecast.not_issued_word', 'not issued')}</small>
        </button>
      ))}
    </div>
  );
}
