// The reading panel's pieces (BUILD_SPEC.md 2.7, concept A L203-256). The panel itself is the `Sheet` (the grid cell on a desk, the bottom sheet on a phone);
// this file holds what goes inside it: the faded content wrapper, blocks, the head, counts, buttons, toggle, advisory footer and the dashed note.
import { useState, type ReactNode } from 'react';

/** The content wrapper. A new `contentKey` swaps the content and fades it in (.18 s, none under reduced motion). */
export function Reading({ contentKey, children }: { contentKey?: string | number; children: ReactNode }) {
  return <div key={contentKey} className="read fade">{children}</div>;
}

/** One block: padding 14 18, a rule below (none on the last). `label` is the small heading. */
export function Block({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  return <section className={`blk${className ? ` ${className}` : ''}`}>{label && <h3>{label}</h3>}{children}</section>;
}

/** The first block: back link, eyebrow, title, then anything under the title (a level badge, a bearing card) and the one-line `peek` shown on a phone. */
export function Head({ eye, title, peek, back, children }: { eye?: ReactNode; title: ReactNode; peek?: ReactNode; back?: { label: string; onClick: () => void }; children?: ReactNode }) {
  return (
    <section className="blk head">
      {back && <button type="button" className="back" onClick={back.onClick}>‹ {back.label}</button>}
      {eye && <p className="eye">{eye}</p>}
      <h2 className="ttl">{title}</h2>
      {children}
      {peek && <p className="peek">{peek}</p>}
    </section>
  );
}

export type CountRow = { n: number; label: string; note?: string; share?: number };
/** Counts with a bar: number, label, small note, and a bar of `share` (0 to 1) of the column. */
export function Counts({ rows, caption }: { rows: CountRow[]; caption: string }) {
  return (
    <table className="counts">
      <caption className="vh">{caption}</caption>
      <tbody>{rows.map(r => <tr key={r.label}><td className="n">{r.n}</td><td>{r.label}</td><td>{r.note}</td><td className="bar">{r.share !== undefined && <i style={{ width: `${Math.round(r.share * 100)}%` }} aria-hidden="true" />}</td></tr>)}</tbody>
    </table>
  );
}

/** The two buttons side by side. */
export const Acts = ({ children }: { children: ReactNode }) => <div className="acts">{children}</div>;

/** A button of the reading. After a press that records something, `done` shows the sentence in its place (the screen says what was kept and where). */
export function Btn({ children, pri, done, onClick, type = 'button' }: { children: ReactNode; pri?: boolean; done?: boolean; onClick?: () => void; type?: 'button' | 'submit' }) {
  return <button type={type} className={`btn${pri ? ' pri' : ''}`} data-done={done ? 'true' : undefined} onClick={onClick}>{children}</button>;
}

/** A switch with a state in `aria-pressed` and the word beside it. */
export function Toggle({ label, pressed, onChange }: { label: string; pressed: boolean; onChange: (pressed: boolean) => void }) {
  return <button type="button" className="tg" aria-pressed={pressed} onClick={() => onChange(!pressed)}><i aria-hidden="true" />{label}</button>;
}

/** A button that records once: it shows `idle`, then `done`. */
export function RecordBtn({ idle, done, onRecord, pri }: { idle: string; done: string; onRecord?: () => void; pri?: boolean }) {
  const [on, setOn] = useState(false);
  return <Btn pri={pri} done={on} onClick={() => { setOn(true); onRecord?.(); }}>{on ? done : idle}</Btn>;
}

/** What to do: 15 px, semi-bold. */
export const Act = ({ children }: { children: ReactNode }) => <p className="act">{children}</p>;
/** A limit line under a paragraph (12.5 px, softer ink). */
export const Lim = ({ children }: { children: ReactNode }) => <p className="lim">{children}</p>;
/** The advisory footer of a screen (12 px, softest ink). */
export const Advisory = ({ children }: { children: ReactNode }) => <p className="adv">{children}</p>;
/** A dashed box for a rule the reader must not miss (for example that spread outlines are for the control room only). */
export const Note = ({ children }: { children: ReactNode }) => <p className="note">{children}</p>;
