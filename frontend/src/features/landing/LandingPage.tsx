import { useTranslation } from 'react-i18next';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useSession } from '../../app/session';
import { homePath } from '../../ui/nav';
import { Brand } from '../../components/Brand';
import { LightControl } from '../../ui/ground/LightControl';
import { Patterns } from '../../ui/ground/Patterns';
import { HeroMap } from './HeroMap';
import { Sections, St } from './Sections';
import '../../styles/public.css';

const STATUS = [
  ['fc', 'Next-day forecast', 'built', 'Live for Tamil Nadu and Karnataka.'],
  ['sat', 'Satellite detections', 'built', 'Every detection is kept; quality groups only sort.'],
  ['sp', 'Spread outlook', 'replay', 'Four archived fires of 2025.'],
  ['stn', 'Lookout stations', 'illus', 'In design and simulation. None deployed.'],
] as const;

/** The public first page: no shell, full width. The archived forecast map beside a panel that says what the product is and what is running, then one sheet of four sections. */
export function LandingPage() {
  const { t } = useTranslation();
  const { role } = useSession();
  const [params] = useSearchParams();
  // The installed app opens on the person's own workspace, not on the introduction.
  if (role && params.get('source') === 'pwa') return <Navigate to={homePath(role)} replace />;
  return (
    <div data-rq-app className="pb">
      <Patterns />
      <a href="#main" className="skip">{t('app.skip')}</a>
      <header className="pb-top">
        <Link to="/" aria-label={t('app.name')} className="brand"><Brand markOnly /><span>TerraWatch</span></Link>
        <Link to="/login?next=/citizen/report" className="tbtn">{t('landing.hero.report', 'Report a fire')}</Link>
        <Link to="/login" className="tbtn pri">{t('app.signin', 'Sign in')}</Link>
      </header>

      <main id="main">
        <section className="pb-hero" aria-labelledby="pb-h1">
          <HeroMap />
          <div className="pb-panel">
            <div className="blk">
              <h1 className="ttl" id="pb-h1">{t('landing.v7.title', 'Next-day forest fire forecasts for forest departments')}</h1>
              <p className="lead">{t('landing.v7.lead', 'Every day, each forest area of about 55 km gets a level for the next day, None, Moderate, High or Extreme, with the places to look first. Rangers and the control room work from one app. Software suggests; people decide.')}</p>
            </div>
            <div className="blk">
              <h2 className="pb-lab">{t('landing.v7.running', 'What is running today')}</h2>
              <ul className="pb-status">
                {STATUS.map(([id, name, s, note]) => <li key={id}><span className="nm">{t(`landing.v7.row_${id}`, name)}</span><St s={s} /><span className="lim">{t(`landing.v7.row_${id}_n`, note)}</span></li>)}
              </ul>
            </div>
            <div className="blk">
              <div className="acts two">
                <Link className="btn pri" to="/login">{t('app.signin', 'Sign in')}</Link>
                <Link className="btn" to="/request-access">{t('landing.v7.request', 'Request access')}</Link>
              </div>
              <p className="cit">{t('landing.v7.cit', 'Not forest staff?')} <Link to="/login?next=/citizen/report">{t('landing.hero.report', 'Report a fire')}</Link> {t('landing.v7.or', 'or')} <Link to="/citizen/near-me">{t('landing.v7.see_areas', 'see verified fire areas')}</Link>.</p>
            </div>
            <div className="blk">
              <div className="pb-call"><p>{t('landing.v7.call_first', 'Fire or danger to life? Call 112 first.')}</p><a className="tbtn" href="tel:112">{t('citizen.v2.call_112', 'Call 112')}</a></div>
            </div>
          </div>
        </section>

        <Sections />
      </main>

      <footer className="pb-foot">
        <div className="pb-call"><p>{t('landing.v7.call_foot', 'If anyone is in danger, call emergency services first.')}</p><a className="tbtn" href="tel:112">{t('citizen.v2.call_112', 'Call 112')}</a></div>
        <div>
          <details>
            <summary>{t('landing.v7.data_h', 'Your data and privacy')}</summary>
            {(['1', '2'] as const).map(n => <p key={n}><b>{t(`landing.data.q${n}`)}</b> {t(`landing.data.a${n}`)}</p>)}
          </details>
          <p className="src">{t('landing.footer.sources')}</p>
        </div>
        <LightControl />
      </footer>
    </div>
  );
}
