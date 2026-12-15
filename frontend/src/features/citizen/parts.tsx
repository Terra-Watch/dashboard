// Small pieces shared by the citizen screens (BUILD_SPEC.md 2.26, derived): sheet of blocks, note, status chip, field, loading and empty states.
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { RUNGS, type Rung } from '../../ui/ladder';
import './citizen.css';

/** The document column. */
export const Doc = ({ children }: { children: ReactNode }) => <div className="cz-doc">{children}</div>;
/** A sheet of blocks: --c-panel, 1px rule, no radius. */
export const Panel = ({ children, label }: { children: ReactNode; label?: string }) => <section className="cz-sheet" aria-label={label}>{children}</section>;
export const Blk = ({ title, children }: { title?: string; children: ReactNode }) => <div className="blk">{title && <h3>{title}</h3>}{children}</div>;

type NoteKind = 'info' | 'success' | 'warning' | 'danger';
const MARKS: Record<NoteKind, string> = { info: 'i', success: '✓', warning: '!', danger: '!' };
/** A message with a mark and words. Warning and danger are announced as alerts; the rest as status. */
export function Note({ kind = 'info', title, children }: { kind?: NoteKind; title?: string; children?: ReactNode }) {
  return (
    <div role={kind === 'warning' || kind === 'danger' ? 'alert' : 'status'} className={`cz-note ${kind}`}>
      <span className="cz-mk" aria-hidden="true">{MARKS[kind]}</span>
      <div>{title && <span className="t">{title}</span>}{children}</div>
    </div>
  );
}

/** Where a claim sits on the ladder, in words. A report nobody has checked is the dashed blue chip. */
export function Status({ rung }: { rung: Rung }) {
  const { t } = useTranslation();
  const { tone, labelKey } = RUNGS[rung];
  return <span className={`cz-chip${tone === 'unconfirmed' ? ' unconf' : tone === 'neutral' ? ' neutral' : ''}`} data-rung={rung}>{t(labelKey)}</span>;
}

/** A labelled control. The control sits inside the label (so the label names it); hint and error follow. */
export function Fld({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div className="cz-fld">
      <label><span className="lab">{label}</span>{children}</label>
      {hint && <p className="cz-lim">{hint}</p>}
      {error && <p role="alert" className="cz-err"><span className="cz-mk" aria-hidden="true">!</span>{error}</p>}
    </div>
  );
}

export function Loading({ lines = 3 }: { lines?: number }) {
  return <div role="status" aria-busy="true" aria-label="Loading">{Array.from({ length: lines }, (_, i) => <div key={i} className={`skel ${i === 0 ? 'w8' : i % 2 ? 'w6' : ''}`} />)}</div>;
}

/** Nothing to show yet: a ruled card that says what is missing. */
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="statecard" style={{ margin: 0 }}><h3>{title}</h3>{children && <p className="lim">{children}</p>}{action && <div className="acts" style={{ marginTop: 12 }}>{action}</div>}</div>;
}

export function Failed({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  const { t } = useTranslation();
  return <Note kind="danger">{children}{onRetry && <> <button type="button" className="cz-link" onClick={onRetry}>{t('citizen.retry', 'Try again')}</button></>}</Note>;
}

/** The head of a screen that names itself (the context bar shows the section name). */
export const Head = ({ eye, title, sub }: { eye?: ReactNode; title: ReactNode; sub?: ReactNode }) => (
  <div className="blk">{eye && <p className="eye">{eye}</p>}<h2 className="ttl">{title}</h2>{sub && <p className="cz-lim" style={{ marginTop: 6 }}>{sub}</p>}</div>
);
