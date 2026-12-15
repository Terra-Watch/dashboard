import { useTranslation } from 'react-i18next';
import '../features/citizen/citizen.css';

/** The one line that must never be missed: in danger, call 112 first. A tap dials. Not a message box, so it cannot be mistaken for one. */
export function EmergencyStrip({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div className={`cz-emerg ${className}`}>
      <p>{t('landing.hero.emergency')}</p>
      <a href="tel:112">{t('citizen.v2.call_112', 'Call 112')}</a>
    </div>
  );
}
