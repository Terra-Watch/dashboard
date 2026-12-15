// The row list of the reading (BUILD_SPEC.md 2.9, concept A L227-239): mark, name with a small line, right-hand text. Rows are buttons (or links) in tab order;
// ArrowUp and ArrowDown move focus between the rows of one list, Enter selects.
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';

type RowProps = {
  mark?: ReactNode; gridRef?: ReactNode; name: ReactNode; sub?: ReactNode; strong?: ReactNode; right?: ReactNode;
  current?: boolean; onClick?: () => void; to?: string; label?: string;
  /** Lets a screen find this row again (focus returns to it after Escape). */
  dataKey?: string | number;
};

/** One row. `strong` is the bold first line on the right ("Extreme", "2.0 km"), `right` the second line. `to` makes it a link. */
export function Row({ mark, gridRef, name, sub, strong, right, current, onClick, to, label, dataKey }: RowProps) {
  const body = (
    <>
      <span className="kmk">{mark}</span>
      <span className="nm">{gridRef}{name}{sub && <small>{sub}</small>}</span>
      <span className="rt">{strong && <b>{strong}</b>}{right}</span>
    </>
  );
  const common = { className: 'row', 'aria-current': current ? ('true' as const) : undefined, 'aria-label': label, 'data-row': dataKey };
  return <li>{to ? <Link to={to} {...common}>{body}</Link> : <button type="button" onClick={onClick} {...common}>{body}</button>}</li>;
}

/** The list. `label` names it for assistive technology. */
export function Rows({ children, label }: { children: ReactNode; label?: string }) {
  const list = useRef<HTMLUListElement>(null);
  const move = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLElement>('.row') ?? []);
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    e.preventDefault();
    rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
  return <ul className="rows" ref={list} aria-label={label} onKeyDown={move}>{children}</ul>;
}

/** The grid reference box before a name in 2D ("C3"). */
export const GridRef = ({ children }: { children: ReactNode }) => <span className="ref">{children}</span>;
