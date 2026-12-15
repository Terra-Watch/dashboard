import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Brand } from '../../components/Brand';
import '../../styles/public.css';

/** The one frame for sign-in, registration and password reset: a `--c-bar` page with one 392 px panel (BUILD_SPEC 3.4). */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div data-rq-app className="pb">
      <main id="main" className="pb-page">
        <section aria-labelledby="auth-title" className="pb-card">
          <Link to="/" aria-label={t('app.name')} className="brand" style={{ display: 'inline-flex' }}><Brand markOnly /><span>TerraWatch</span></Link>
          <h1 id="auth-title">{title}</h1>
          {subtitle && <p className="sub">{subtitle}</p>}
          <div className="body">{children}</div>
        </section>
      </main>
    </div>
  );
}
