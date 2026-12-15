import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { completePasswordReset, SignInError } from '../../app/session';
import { AuthError, AuthOk } from './AuthField';
import { AuthLayout } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { checkPassword } from './rules';

export function ResetPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [state, setState] = useState<'form' | 'done' | 'invalid'>(token ? 'form' : 'invalid');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const check = checkPassword(password);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!check.ok) return;
    setBusy(true); setProblem('');
    try { await completePasswordReset(token, password); setState('done'); }
    catch (reason) { if (reason instanceof SignInError && reason.kind === 'invalid') setState('invalid'); else setProblem(reason instanceof Error ? reason.message : t('auth.network')); }
    finally { setBusy(false); }
  }

  return (
    <AuthLayout title={t('auth.reset.title')}>
      {state === 'invalid' && <><AuthError>{t('auth.reset.invalid')}</AuthError><p className="pb-links"><Link to="/forgot">{t('auth.forgot.submit')}</Link></p></>}
      {state === 'done' && <><AuthOk>{t('auth.reset.done')}</AuthOk><p className="pb-links"><Link to="/login">{t('auth.submit')}</Link></p></>}
      {state === 'form' && (
        <>{problem && <AuthError>{problem}</AuthError>}<form onSubmit={event => void submit(event)} noValidate>
          <PasswordField label={t('auth.reset.new')} autoComplete="new-password" hint={t('auth.register.rules')} value={password} onChange={event => setPassword(event.target.value)} />
          <button type="submit" className="btn pri" aria-busy={busy || undefined} disabled={!check.ok}>{t('auth.reset.submit')}</button>
        </form></>
      )}
    </AuthLayout>
  );
}
