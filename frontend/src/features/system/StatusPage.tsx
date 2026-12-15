import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Brand } from '../../components/Brand';
import { useSession } from '../../app/session';
import { homePath } from '../../ui/nav';
import '../../styles/public.css';

type Kind = 'not_found' | 'offline' | 'session_expired';
const COPY: Record<Kind, { title: string; body: string }> = {
  not_found: { title: 'This page does not exist.', body: 'The address may be mistyped, or the page has moved.' },
  offline: { title: 'You are offline.', body: 'Pages you already opened still work. Reports and observations you write are kept on this device and sent when the connection returns.' },
  session_expired: { title: 'Your session ended.', body: 'Sign in again to continue. Anything saved on this device is still here.' },
};

/** One plain page for the few states that are not a screen: not found, offline, signed out. A centred state card (BUILD_SPEC 2.11) on the `--c-bar` page. */
export function StatusPage({ kind }: { kind: Kind }) {
  const { t } = useTranslation();
  const { role } = useSession();
  const copy = COPY[kind];
  return (
    <div data-rq-app className="pb">
      <main id="main" className="pb-page">
        <section className="pb-card" aria-labelledby="status-title">
          <Link to="/" aria-label={t('app.name')} className="brand" style={{ display: 'inline-flex' }}><Brand markOnly /><span>TerraWatch</span></Link>
          <div className="statecard">
            <h1 id="status-title" style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 700 }}>{t(`status.${kind}.title`, copy.title)}</h1>
            <p className="lim">{t(`status.${kind}.body`, copy.body)}</p>
            <div className="acts">
              <Link className="btn pri" to={role ? homePath(role) : '/'}>{role ? t('citizen.go_home', 'Go to your workspace') : t('auth.back_home', 'Back to the start')}</Link>
              {!role && <Link className="btn" to="/login">{t('auth.submit')}</Link>}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
