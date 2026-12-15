import { useMemo } from 'react';

/** `dash` draws the second series dashed, so two lines are told apart by shape and the legend, not by colour. */
type Line = { name: string; values: Array<number | null>; dash?: boolean };

/** A small line chart in SVG (concept A: 1 px ink lines, `--c-line` grid, 11 px labels). One or two series over the same times; a missing reading is a gap, not zero (a silent station is a gap). */
export function Chart({ times, lines, unit, label, height = 150 }: { times: string[]; lines: Line[]; unit: string; label: string; height?: number }) {
  const W = 600, pad = { l: 40, r: 8, t: 8, b: 20 };
  const all = lines.flatMap(l => l.values.filter((v): v is number => v !== null));
  const { lo, hi } = useMemo(() => { if (!all.length) return { lo: 0, hi: 1 }; const a = Math.min(...all), b = Math.max(...all); const m = (b - a) * 0.1 || 1; return { lo: Math.max(0, a - m), hi: b + m }; }, [all.join()]);  // eslint-disable-line react-hooks/exhaustive-deps
  const x = (i: number) => pad.l + (times.length > 1 ? (i / (times.length - 1)) * (W - pad.l - pad.r) : 0);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const paths = lines.map(l => { const segs: string[] = []; let cur = ''; l.values.forEach((v, i) => { if (v === null) { if (cur) segs.push(cur); cur = ''; } else cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; }); if (cur) segs.push(cur); return segs; });
  const long = times.length > 1 && new Date(times[times.length - 1]).getTime() - new Date(times[0]).getTime() > 36 * 3600e3;
  const tl = (iso: string) => new Date(iso).toLocaleString([], { hour: '2-digit', minute: '2-digit', day: long ? '2-digit' : undefined, month: long ? 'short' : undefined });
  const grid = [0, 0.5, 1].map(f => pad.t + f * (height - pad.t - pad.b));
  const label11 = { fontSize: 11, fill: 'var(--c-ink3)' };
  return (
    <figure className="m-0">
      <svg role="img" aria-label={all.length ? `${label}: from ${Math.min(...all).toFixed(0)} to ${Math.max(...all).toFixed(0)} ${unit}` : `${label}: no readings in this period`} viewBox={`0 0 ${W} ${height}`} className="w-full">
        {grid.map(g => <line key={g} x1={pad.l} x2={W - pad.r} y1={g} y2={g} stroke="var(--c-line)" strokeWidth="1" />)}
        <text x={pad.l - 4} y={pad.t + 8} textAnchor="end" {...label11}>{hi.toFixed(0)}</text>
        <text x={pad.l - 4} y={height - pad.b} textAnchor="end" {...label11}>{lo.toFixed(0)}</text>
        {times.length > 1 && <><text x={pad.l} y={height - 4} {...label11}>{tl(times[0])}</text><text x={W - pad.r} y={height - 4} textAnchor="end" {...label11}>{tl(times[times.length - 1])}</text></>}
        {paths.map((segs, i) => segs.map((d, j) => <path key={`${i}-${j}`} d={d} fill="none" stroke={lines[i].dash ? 'var(--c-ink2)' : 'var(--c-ink)'} strokeWidth="1" strokeDasharray={lines[i].dash ? '4 3' : undefined} />))}
      </svg>
      <figcaption className="cap">{lines.map(l => <span key={l.name}><svg viewBox="0 0 22 6" aria-hidden="true"><line x1="0" x2="22" y1="3" y2="3" stroke={l.dash ? 'var(--c-ink2)' : 'var(--c-ink)'} strokeWidth="1.5" strokeDasharray={l.dash ? '4 3' : undefined} /></svg>{l.name}</span>)}<span>{unit}</span></figcaption>
    </figure>
  );
}
