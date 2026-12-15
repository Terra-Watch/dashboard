import { useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthField } from './AuthField';

/** The password and its "show" toggle (concept A `.tg`). */
export function PasswordField({ label, error, hint, autoComplete, ...rest }: { label: string; error?: string | null; hint?: string; autoComplete: 'current-password' | 'new-password' } & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'autoComplete'>) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <AuthField label={label} error={error} hint={hint} type={shown ? 'text' : 'password'} autoComplete={autoComplete} spellCheck={false} autoCapitalize="none" {...rest} />
      <button type="button" className="tg" aria-pressed={shown} onClick={() => setShown(value => !value)}><i aria-hidden="true" />{shown ? t('auth.hide') : t('auth.show')}</button>
    </div>
  );
}
