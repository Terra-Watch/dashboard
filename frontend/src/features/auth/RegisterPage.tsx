import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { registerCitizen } from '../../app/session';
import { homePath } from '../../ui/nav';
import { AuthError, AuthField } from './AuthField';
import { AuthLayout } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { checkPassword } from './rules';

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const check = checkPassword(password, email);
  const ready = name.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && check.ok && consent;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!consent) { setProblem(t('auth.register.consent_needed')); return; }
    if (!ready) return;
    setBusy(true); setProblem('');
    try { await registerCitizen({ name, email, password, acceptedTerms: consent }); navigate(homePath('citizen'), { replace: true }); }
    catch (reason) { setProblem(reason instanceof Error ? reason.message : t('auth.network')); }
    finally { setBusy(false); }
  }

  const Rule = ({ ok, text }: { ok: boolean; text: string }) => <li data-ok={ok}><i aria-hidden="true" /><span>{text}{ok ? ' ✓' : ''}</span></li>;

  return (
    <AuthLayout title={t('auth.register.title')}>
      {problem && <AuthError>{problem}</AuthError>}
      <form onSubmit={event => void submit(event)} noValidate>
        <AuthField label={t('auth.register.name')} autoComplete="name" value={name} onChange={event => setName(event.target.value)} />
        <AuthField label={t('auth.email')} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} />
        <PasswordField label={t('auth.password')} autoComplete="new-password" hint={t('auth.register.rules')} value={password} onChange={event => setPassword(event.target.value)} />
        {password && (
          <ul className="pb-rules" aria-live="polite">
            <Rule ok={check.lengthOk} text={t('citizen.v2.rule_len', '10 or more characters')} /><Rule ok={check.notCommon} text={t('citizen.v2.rule_common', 'Not a common password')} /><Rule ok={check.notEmail} text={t('citizen.v2.rule_email', 'Does not contain your email')} />
          </ul>
        )}
        <label className="pb-check">
          <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
          <span>{t('auth.register.consent')}</span>
        </label>
        <button type="submit" className="btn pri" aria-busy={busy || undefined} disabled={!ready}>{t('auth.register.submit')}</button>
      </form>
      <p className="pb-links"><Link to="/login">{t('auth.register.have')}</Link></p>
    </AuthLayout>
  );
}
