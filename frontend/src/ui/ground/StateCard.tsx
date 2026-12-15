// States (BUILD_SPEC.md 2.11, concept A L259-260, L950-951). On a document screen or an empty list: a ruled card that says what is missing and shows nothing in its place.
// In the reading: blocks, not a card (`StateReading`).
import type { ReactNode } from 'react';
import { Block, Head } from './Reading';

/** A state card: a title naming what is missing, one line on why, and optionally a button or two. */
export function StateCard({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="statecard">
      <h3>{title}</h3>
      {children && <p className="lim">{children}</p>}
      {action && <div className="acts" style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}

/** "Not issued yet", "Forecast not loaded": a head block, the plain sentence, an optional limit line and an optional pair of buttons. */
export function StateReading({ eye, title, peek, children, lim, actions }: { eye: string; title: string; peek?: string; children: ReactNode; lim?: string; actions?: ReactNode }) {
  return (
    <>
      <Head eye={eye} title={title} peek={peek} />
      <Block>
        <p>{children}</p>
        {lim && <p className="lim">{lim}</p>}
        {actions && <div className="acts" style={{ marginTop: 12 }}>{actions}</div>}
      </Block>
    </>
  );
}
