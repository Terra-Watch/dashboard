import type { ReactNode } from 'react';
import { Msg } from './ground/Form';

// Card, EmptyState, LoadError and Skeleton are the document look (forms.css).
export function Card({ title, children, className = '', headingLevel = 2 }: { title?: string; children: ReactNode; className?: string; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className={`docsheet ${className}`}>
      {title && <Heading className="dh">{title}</Heading>}
      <div className="dbody">{children}</div>
    </section>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="statecard"><h3>{title}</h3>{children && <p className="lim">{children}</p>}{action && <div className="acts" style={{ marginTop: 12 }}>{action}</div>}</div>;
}

export function LoadError({ message, onRetry, retryLabel = 'Try again' }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return <Msg kind="danger">{message}{onRetry && <> <button type="button" onClick={onRetry} className="tbtn sm" style={{ marginTop: 6 }}>{retryLabel}</button></>}</Msg>;
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return <div role="status" aria-busy="true" aria-label="Loading">{Array.from({ length: lines }, (_, index) => <div key={index} className="skel" style={{ width: `${90 - index * 12}%` }} />)}</div>;
}
