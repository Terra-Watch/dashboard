// Level swatches and the level badge (BUILD_SPEC.md 2.8, concept A L216-219, L519). The patterns are the hidden defs in Patterns.tsx.
// A level is told by brightness, hatch, frame and word together, never by colour alone.
import type { LevelId } from '../../features/forecast/model';

export type SwatchKind = LevelId | 'band3' | 'band2' | 'band1' | 'burned' | 'look';

/** The 30x16 framed cell. `size` is set by CSS (30x16 in the legend, 26x16 in a row, 40x24 in a badge). */
export function Swatch({ kind }: { kind: SwatchKind }) {
  return <svg className="sw" viewBox="0 0 30 16" aria-hidden="true"><rect x=".5" y=".5" width="29" height="15" fill={`url(#sp-${kind})`} stroke="var(--c-line2)" /></svg>;
}

export const LEVEL_WORD: Record<LevelId, string> = { none: 'None', moderate: 'Moderate', high: 'High', extreme: 'Extreme' };
export const LEVEL_FROM: Record<LevelId, string> = { none: 'under 10 %', moderate: '10 % or more', high: '30 % or more', extreme: '60 % or more' };

/** Swatch, level word and what it starts from, e.g. "Extreme  60 % or more". */
export function LevelBadge({ level }: { level: LevelId }) {
  return <div className="badge"><Swatch kind={level} /><b>{LEVEL_WORD[level]}</b><span>{LEVEL_FROM[level]}</span></div>;
}

/** The level in one line for a place where a row or a badge would be too much: swatch and word. */
export function LevelChip({ level }: { level: LevelId }) {
  return <span className="lvchip"><Swatch kind={level} /><b>{LEVEL_WORD[level]}</b></span>;
}
