// Small flat pieces shared by the Queue, Incident and Log a report screens (BUILD_SPEC.md phase 10): a message, form fields and a button that can be busy.
// The message and the fields are the kit's (ui/ground/Form.tsx, 2.26); the old local names stay as aliases.
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export { Msg } from '../../ui/ground/Form';
export { TextField as Text, TextArea as Area, SelectField as Pick } from '../../ui/ground/Form';

/** The reading's button (`.btn`), with `loading` (disabled and marked busy) and `dng` for the one that cannot be undone. */
export function Press({ pri, dng, loading, children, disabled, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { pri?: boolean; dng?: boolean; loading?: boolean }) {
  return <button type={type} className={`btn${pri ? ' pri' : ''}${dng ? ' dng' : ''}`} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>{children}</button>;
}

/** A ruled panel with one titled block, the document-screen counterpart of a reading block. */
export function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return <section className="dpanel"><div className="blk">{title && <h3>{title}</h3>}{children}</div></section>;
}
