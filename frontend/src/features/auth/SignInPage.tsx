import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { signIn, SignInError } from '../../app/session';
import { productRole } from '../../ui/nav';
import { AuthError, AuthField } from './AuthField';
import { AuthLayout } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { safeNext } from './rules';

export function SignInPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || !password) { setProblem(t('auth.required')); return; }
    setBusy(true); setProblem('');
    try {
      const user = await signIn(email, password);
      navigate(safeNext(params.get('next'), productRole(user.role)), { replace: true });
    } catch (reason) {
      const kind = reason instanceof SignInError ? reason.kind : 'network';
      setProblem(kind === 'invalid' ? t('auth.invalid') : kind === 'locked' ? t('auth.locked') : kind === 'network' ? t('auth.network') : t('auth.other'));
    } finally { setBusy(false); }
  }

  return (
    <AuthLayout title={t('auth.title')} subtitle={t('auth.subtitle')}>
      {problem && <AuthError>{problem}</AuthError>}
      <form onSubmit={event => void submit(event)} noValidate>
        <AuthField label={t('auth.email')} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} />
        <PasswordField label={t('auth.password')} autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} />
        <button type="submit" className="btn pri" disabled={busy} aria-busy={busy || undefined}>{t('auth.submit')}</button>
      </form>
      <div className="pb-links">
        <Link to="/forgot">{t('auth.forgot_link')}</Link>
        <Link to="/register">{t('auth.create')}</Link>
        <details>
          <summary>{t('citizen.v2.staff_summary', 'Are you staff?')}</summary>
          <p>{t('auth.staffnote')}</p>
          <Link to="/request-access">{t('auth.access.link', 'Ask for staff access')}</Link>
        </details>
      </div>
    </AuthLayout>
  );
}
