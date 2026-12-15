import { useState, type ReactNode } from 'react';

export type KeyRow = { mark: ReactNode; label: string; note?: string };

/** The map key (concept A `#legend`, L150-157): a titled panel, open or closed, with rows of mark, words and small print. Meaning is never in colour alone: every row has a word. */
export function MapKey({ title, rows, note, defaultOpen = true, testId = 'map-key' }: { title: string; rows: KeyRow[]; note?: string; defaultOpen?: boolean; testId?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div id="legend" data-open={open} data-testid={testId}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <span>{title}</span>
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 8l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
      <div className="lg">
        {rows.map(row => <KeyRowView key={row.label} row={row} />)}
        {note && <div className="full">{note}</div>}
      </div>
    </div>
  );
}

function KeyRowView({ row }: { row: KeyRow }) {
  return <>{row.mark}<span>{row.label}</span><span className="t">{row.note ?? ''}</span></>;
}
