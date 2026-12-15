import type { ReactNode } from 'react';

type Props = { title: string; meta?: string; chips?: ReactNode; loading?: boolean; children?: ReactNode; h1Ref?: React.Ref<HTMLHeadingElement> };

/** The one bar above the stage (52 px; 50 on a phone). The title is the screen name; on a phone it is hidden because the current tab names the screen. */
export function ContextBar({ title, meta, chips, loading, children, h1Ref }: Props) {
  return (
    <header id="ctx">
      <h1 ref={h1Ref} tabIndex={-1}>{title}</h1>
      {meta && <span className="meta">{meta}</span>}
      {children}
      <div className="chips">{chips}</div>
      {loading && <div id="loadbar" role="progressbar" aria-label="Loading" />}
    </header>
  );
}
