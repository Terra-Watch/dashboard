// Document screens without a map (BUILD_SPEC.md 2.26, 2.25; derived, not drawn): the sheet, form fields, choices, messages, buttons, tabs and status marks.
// Styles are in styles/forms.css. The older `ui/Field`, `ui/Button`, `ui/Notice` and `ui/Page` are thin wrappers over these until phase 14 removes them.
import { useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

/** The column of a document screen: 720 px, or 980 px with `wide` (a table needs the room). */
export function DocPage({ wide, intro, children }: { wide?: boolean; intro?: ReactNode; children: ReactNode }) {
  return <div className={`docwrap${wide ? ' wide' : ''}`}>{intro && <p className="docintro">{intro}</p>}{children}</div>;
}

/** A section on a `--c-panel` sheet with a 1 px rule. `flush` leaves out the body padding for lists that draw their own rows. Named for assistive technology by its heading. */
export function DocSheet({ title, count, ask, id, flush, headingLevel = 2, className = '', children }: { title?: ReactNode; count?: number; ask?: ReactNode; id?: string; flush?: boolean; headingLevel?: 2 | 3; className?: string; children: ReactNode }) {
  const auto = useId(); const hid = `${id ?? auto}-h`;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className={`docsheet ${className}`} aria-labelledby={title ? hid : undefined}>
      {title && <Heading id={hid} className="dh">{title}{count !== undefined && <span className="n">{count}</span>}{ask && <span className="ask">{ask}</span>}</Heading>}
      {flush ? children : <div className="dbody">{children}</div>}
    </section>
  );
}

type Kind = 'info' | 'success' | 'warning' | 'danger' | 'unconfirmed';
const MSG: Record<Kind, { mark: string; role: 'status' | 'alert'; cls: string }> = {
  unconfirmed: { mark: '?', role: 'status', cls: ' unconfirmed' },
  info: { mark: 'i', role: 'status', cls: '' }, success: { mark: '✓', role: 'status', cls: '' },
  warning: { mark: '!', role: 'alert', cls: ' warning' }, danger: { mark: '!', role: 'alert', cls: ' danger' },
};
/** A message: a boxed mark and words, so meaning never depends on colour. */
export function Msg({ kind = 'info', title, children, className = '' }: { kind?: Kind; title?: string; children?: ReactNode; className?: string }) {
  const { mark, role, cls } = MSG[kind];
  return <div role={role} className={`msg${cls} ${className}`}><span className="mk" aria-hidden="true">{mark}</span><div>{title && <span className="ttl2">{title}</span>}{children}</div></div>;
}

type Common = { label: string; hint?: ReactNode; error?: string | null; action?: ReactNode };
function Wrapper({ id, label, hint, error, action, children }: Common & { id: string; children: ReactNode }) {
  return (
    <div className="fld">
      <div className="lab"><label htmlFor={id}>{label}</label>{action}</div>
      {children}
      {hint && <p id={`${id}-hint`} className="lim">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="err"><span className="mk" aria-hidden="true">!</span>{error}</p>}
    </div>
  );
}
const describedBy = (id: string, hint: unknown, error: unknown) => [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;

export function TextField({ label, hint, error, action, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <Wrapper id={id} label={label} hint={hint} error={error} action={action}><input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} {...rest} /></Wrapper>;
}
export function TextArea({ label, hint, error, action, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <Wrapper id={id} label={label} hint={hint} error={error} action={action}><textarea id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} {...rest} /></Wrapper>;
}
export function SelectField({ label, hint, error, action, children, ...rest }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <Wrapper id={id} label={label} hint={hint} error={error} action={action}><select id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, hint, error)} {...rest}>{children}</select></Wrapper>;
}

/** A group of checkboxes or radios under one legend. */
export function Group({ legend, row, children }: { legend: string; row?: boolean; children: ReactNode }) {
  return <fieldset className="grp"><legend>{legend}</legend><div className={row ? 'chkrow' : undefined}>{children}</div></fieldset>;
}
type Choice = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode };
export const CheckRow = ({ label, ...rest }: Choice) => <label className="chk"><input type="checkbox" {...rest} />{label}</label>;
export const RadioRow = ({ label, ...rest }: Choice) => <label className="chk"><input type="radio" {...rest} />{label}</label>;

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; icon?: ReactNode; block?: boolean };
/** The reading's `.btn`. `primary` is the one filled button of a form; `danger` looks the same as secondary (the words carry it). */
export function Button({ variant = 'secondary', loading = false, icon, block = false, className = '', children, disabled, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={`btn${variant === 'primary' ? ' pri' : ''}${variant === 'ghost' ? ' ghost' : ''}${block ? ' full' : ''} ${className}`} {...rest}>{icon}{children}</button>;
}
/** A small text button for an action inside a row (`.tbtn`). */
export function SmallBtn({ pri, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pri?: boolean }) {
  return <button type="button" className={`tbtn sm${pri ? ' pri' : ''} ${className}`} {...rest} />;
}

/** Tabs inside a screen: the `.seg` look with tablist semantics. */
export function SegTabs<T extends string>({ label, value, options, onChange, fill }: { label: string; value: T; options: Array<{ id: T; label: string }>; onChange: (id: T) => void; fill?: boolean }) {
  return (
    <div className={`seg${fill ? ' fill' : ''}`} role="tablist" aria-label={label}>
      {options.map(o => <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

export type MarkKind = 'filled' | 'open' | 'unconf' | 'gap';
const FILL: Record<MarkKind, string> = { filled: 'var(--c-ink)', open: 'none', unconf: 'none', gap: 'url(#sp-look)' };
/** The status mark of 2.25: filled square (active or confirmed by a person), open (waiting), dashed blue turned square (not confirmed), hatched (a gap). */
export function Mark({ kind, size = 8 }: { kind: MarkKind; size?: number }) {
  return kind === 'unconf'
    ? <svg width={size + 4} height={size + 4} viewBox="-6 -6 12 12" aria-hidden="true"><rect x="-4" y="-4" width="8" height="8" transform="rotate(45)" fill="none" stroke="var(--unconf)" strokeWidth="1.6" strokeDasharray="2.5 1.5" /></svg>
    : <svg width={size} height={size} viewBox="0 0 8 8" aria-hidden="true"><rect x=".5" y=".5" width="7" height="7" fill={FILL[kind]} stroke="var(--c-ink)" /></svg>;
}
/** A chip with the mark before its word. */
export const MarkChip = ({ kind, children }: { kind: MarkKind; children: ReactNode }) => <span className="chip"><Mark kind={kind} /><b>{children}</b></span>;
/** The 26 px mark that opens a row. */
export const RowMark = ({ kind }: { kind: MarkKind }) => <Mark kind={kind} size={12} />;
