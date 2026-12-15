// One banner at the top of the stage (BUILD_SPEC.md 2.10, concept A L159-163, L902-904). Texts are given by the screen; the mark and the look are fixed here.
import type { ReactNode } from 'react';

export type BannerKind = 'offline' | 'error' | 'example';
const MARK: Record<BannerKind, string> = { offline: '⌁', error: '!', example: 'E' };

/** Offline: the mark and a line. Error: a line and "Try again". Example: hatched, with "Back to today". `action` is the right-hand text button. */
export function Banner({ kind, children, action }: { kind: BannerKind; children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className={`banner on${kind === 'example' ? ' example' : ''}`}>
      <span className="mk" aria-hidden="true">{MARK[kind]}</span>
      <span>{children}</span>
      {action}
    </div>
  );
}

/** The text button on the right of a banner. */
export const BannerButton = ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => <button type="button" className="tbtn" onClick={onClick}>{children}</button>;
