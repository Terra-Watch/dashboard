// Bearing marks of the Around me reading (BUILD_SPEC.md 2.18, concept A L239, L826-829, L1101-1104): the row arrow, the kind marks, the compass card.
// A bearing is a straight line, not a route. The ring drawn on the map around the person is a map marker (marks.ts `ring`).
import { fmtKm, point8, pointWords } from './geo';

export { IN_SQUARE_KM, youAreInIt } from './geo';

/** The small arrow of a row: a circle and an arrow turned by the bearing. */
export function BearingArrow({ deg, size = 22 }: { deg: number; size?: number }) {
  return (
    <svg className="brg" viewBox="-11 -11 22 22" width={size} height={size} aria-hidden="true">
      <circle r="10" fill="none" stroke="var(--c-line2)" />
      <g transform={`rotate(${deg})`}><path d="M0-9 4 4 0 1-4 4Z" fill="var(--c-ink)" /></g>
    </svg>
  );
}

export type MarkKind = 'det' | 'stn' | 'look' | 'you' | 'task';
/** Row marks by kind: unconfirmed satellite heat (dashed blue diamond), a station (a mast), a place to look (hatched square), a task (a flag) and "you are in it" (filled dot). */
export function KindMark({ kind }: { kind: MarkKind }) {
  return (
    <svg className="brg" viewBox="-11 -11 22 22" aria-hidden="true">
      {kind === 'det' && <rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="none" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" />}
      {kind === 'stn' && <path d="M0-7v14M-5 7h10" stroke="var(--c-ink)" strokeWidth="1.6" />}
      {kind === 'look' && <rect x="-7" y="-7" width="14" height="14" fill="url(#sp-look)" stroke="var(--c-ink)" />}
      {kind === 'task' && <path d="M-4-8V8M-4-7h10l-3 4.5 3 4.5h-10" fill="none" stroke="var(--c-ink)" strokeWidth="1.6" />}
      {kind === 'you' && <circle r="5" fill="var(--c-ink)" />}
    </svg>
  );
}

/** The 84 px compass: a ring, 36 ticks (long at the four main points), an N and an arrow turned by the bearing. */
export function Compass({ deg }: { deg: number }) {
  return (
    <svg viewBox="-44 -44 88 88" aria-hidden="true">
      <circle r="40" fill="none" stroke="var(--c-line2)" />
      {Array.from({ length: 36 }, (_, i) => <line key={i} y1={i % 9 ? -37 : -33} y2={-40} transform={`rotate(${i * 10})`} stroke={`var(--c-ink${i % 9 ? 3 : ''})`} strokeWidth={i % 9 ? 1 : 1.8} />)}
      <text y="-24" textAnchor="middle" fontSize="10" fontWeight="800" fill="var(--c-ink)">N</text>
      <g transform={`rotate(${deg})`}><path d="M0-30 7 6 0 0-7 6Z" fill="var(--c-ink)" /><line y2="14" stroke="var(--c-ink)" strokeWidth="2" /></g>
    </svg>
  );
}

/** The compass card: big distance, direction words with degrees, and the honest line that this is a straight line. `climb` is from the sampled section when there is one. */
export function BearingCard({ km, deg, climb }: { km: number; deg: number; climb?: { up: number; down: number } }) {
  return (
    <div className="bearing">
      <Compass deg={deg} />
      <div>
        <div className="d">{fmtKm(km)}</div>
        <div className="s">{pointWords(deg)} · {Math.round(deg)}°</div>
        <div className="s2">Straight line, not a route{climb ? ` · climb ${climb.up} m${climb.down ? `, down ${climb.down} m` : ''}` : ''}</div>
      </div>
    </div>
  );
}

/** The one line of a row or a phone peek: "2.0 km W · 270°" with the point letters. */
export const bearingLine = (km: number, deg: number): string => `${fmtKm(km)} ${point8(deg)} · ${Math.round(deg)}°`;
