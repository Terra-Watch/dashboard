import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

type Common = { label: string; hint?: ReactNode; error?: string | null; action?: ReactNode };

function Wrap({ id, label, hint, error, children }: Common & { id: string; children: ReactNode }) {
  return (
    <div className="af">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && <p id={`${id}-hint`} className="lim">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="af-err"><span className="pb-mk" aria-hidden="true">!</span>{error}</p>}
    </div>
  );
}
const described = (id: string, hint: unknown, error: unknown) => [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

/** Form fields of the sign-in family (BUILD_SPEC 2.26: label 12/700, 44 px control, 1px line, invalid = ink border plus a "!" line). */
export function AuthField({ label, hint, error, action, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <Wrap id={id} label={label} hint={hint} error={error}><input id={id} aria-invalid={error ? true : undefined} aria-describedby={described(id, hint, error)} {...rest} />{action}</Wrap>;
}
export function AuthSelect({ label, hint, error, children, ...rest }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <Wrap id={id} label={label} hint={hint} error={error}><select id={id} aria-invalid={error ? true : undefined} aria-describedby={described(id, hint, error)} {...rest}>{children}</select></Wrap>;
}
export function AuthArea({ label, hint, error, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <Wrap id={id} label={label} hint={hint} error={error}><textarea id={id} aria-invalid={error ? true : undefined} aria-describedby={described(id, hint, error)} {...rest} /></Wrap>;
}

/** A refusal or failure of the whole form: a "!" box and the words, never saying which part was wrong. */
export function AuthError({ children }: { children: ReactNode }) {
  return <div role="alert" className="pb-err"><span className="pb-mk" aria-hidden="true">!</span><span>{children}</span></div>;
}
export const AuthOk = ({ children }: { children: ReactNode }) => <div role="status" className="pb-ok">{children}</div>;
