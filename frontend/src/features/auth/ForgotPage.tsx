import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { requestPasswordReset } from '../../app/session';
import { AuthError, AuthField, AuthOk } from './AuthField';
import { AuthLayout } from './AuthLayout';

export function ForgotPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<'email' | 'unavailable' | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true); setProblem('');
    try { setResult(await requestPasswordReset(email)); } catch { setProblem(t('auth.network')); } finally { setBusy(false); }
  }

  return (
    <AuthLayout title={t('auth.forgot.title')} subtitle={t('auth.forgot.body')}>
      {result ? (
        result === 'email' ? <AuthOk>{t('auth.forgot.done_email')}</AuthOk> : <AuthError>{t('auth.forgot.done_unavailable')}</AuthError>
      ) : (
        <>{problem && <AuthError>{problem}</AuthError>}<form onSubmit={event => void submit(event)} noValidate>
          <AuthField label={t('auth.email')} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={event => setEmail(event.target.value)} />
          <button type="submit" className="btn pri" aria-busy={busy || undefined} disabled={!email.trim()}>{t('auth.forgot.submit')}</button>
        </form></>
      )}
      <p className="pb-links"><Link to="/login">{t('auth.forgot.back')}</Link></p>
    </AuthLayout>
  );
}
