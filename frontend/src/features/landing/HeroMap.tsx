import { useTranslation } from 'react-i18next';
import { Swatch } from '../../ui/ground/Level';

const MAP = '/landing/forecast-2025-02-18.svg#heromap';
const KEY = [['extreme', 'Extreme', '60% or more'], ['high', 'High', '30% or more'], ['moderate', 'Moderate', '10% or more'], ['none', 'None', 'under 10%']] as const;

/** The archived forecast of 18 Feb 2025 over Karnataka and Tamil Nadu, drawn from the files in public/landing (forest land, one framed square per area, level word, towns), with chips, key and credit. */
export function HeroMap() {
  const { t } = useTranslation();
  const alt = t('landing.v7.map_alt', 'Archived forecast map of Karnataka and Tamil Nadu for 18 February 2025: forest land in green and one framed square per area of about 55 km, each marked with its level word.');
  return (
    <div className="pb-stage">
      <svg className="pb-mapsvg dk" viewBox="0 -34 633 534" preserveAspectRatio="xMidYMid slice" role="img" aria-label={alt}><use href={MAP} /></svg>
      <svg className="pb-mapsvg ph" viewBox="20 20 330 380" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href={MAP} /></svg>
      <div className="pb-ctxs">
        <span className="chip replay"><b>REPLAY</b> {t('landing.v7.archive', '2025 archive')}</span>
        <span className="chip pb-chip2">{t('landing.v7.forecast_for', 'Forecast for 18 February 2025 · Karnataka, Tamil Nadu')}</span>
      </div>
      <div className="pb-lg" role="group" aria-labelledby="pb-lgh">
        <h2 className="pb-lab" id="pb-lgh">{t('landing.v7.key_title', 'Next-day level · forest land')}</h2>
        <ul>
          {KEY.map(([id, word, from]) => <li key={id}><Swatch kind={id} /><b>{t(`landing.v7.lvl_${id}`, word)}</b><span>{t(`landing.v7.from_${id}`, from)}</span></li>)}
        </ul>
        <p>{t('landing.v7.key_note', 'Chance a fire is detected in the area the next day. Not where inside it, how big or how long. Each square is one area of about 55 km; green is forest land.')}</p>
      </div>
      <span className="pb-attr">{t('landing.v7.attr', 'Archived forecast, 18 Feb 2025 · places © OpenStreetMap contributors')}</span>
    </div>
  );
}
