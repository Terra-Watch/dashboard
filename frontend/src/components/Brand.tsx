import { useId } from 'react';

/** TW Monogram (adopted 2026-12-16, D-016): T and W in one stroke; the counter under the W's peak is the only red. Paths are shared by Rail.tsx, the print sheet and public/brand. Minimum size 16 px. */
export const MARK_RED = '#d42a40'; // shortcut: fixed red on all themes (3.7:1 or better on Day, Night, Sunlight); no palette red token exists yet, use it when the level colours are generated.

/** Letters take currentColor; `mono` leaves the counter open (print, stamps). */
export function BrandMarkPaths({ mono = false }: { mono?: boolean }) {
  const clip = `twc-${useId().replace(/:/g, '')}`; // unique per instance so several marks on one page do not share a clipPath
  return (
    <>
      <defs><clipPath id={clip}><path d="M0 5h16v10H0Z" /></clipPath></defs>
      <path fill="currentColor" d="M1 1h14v2.5H9.25V7.5h-2.5V3.5H1Z" />
      <path fill="none" stroke="currentColor" strokeWidth="2.5" strokeMiterlimit="10" clipPath={`url(#${clip})`} d="M0.85 1 4.75 14 8 7l3.25 7 3.9-13" />
      {!mono && <path fill={MARK_RED} d="M8 9.97 10.33 15H5.67Z" />}
    </>
  );
}

/** The mark, or mark plus word, drawn inline so it follows the theme. Word is real text in Atkinson Hyperlegible Next 700. */
export function Brand({ markOnly = false, mono = false, className = '' }: { dark?: boolean; markOnly?: boolean; mono?: boolean; className?: string }) {
  return (
    <svg className={`terrawatch-logo ${className}`} viewBox={markOnly ? '0 0 16 16' : '0 0 142 28'} height={26} width={markOnly ? 26 : 132} role="img" aria-label="TerraWatch" style={{ display: 'block', height: '1.625rem', width: 'auto', color: 'var(--c-ink, currentColor)' }}>
      <title>TerraWatch</title>
      <g transform={markOnly ? undefined : 'scale(1.75)'}><BrandMarkPaths mono={mono} /></g>
      {!markOnly && (
        <text x="34" y="21.4" fontFamily="Atk, 'Atkinson Hyperlegible Next', system-ui, sans-serif" fontSize="20" letterSpacing=".2" fill="currentColor" fontWeight="700">TerraWatch</text>
      )}
    </svg>
  );
}
