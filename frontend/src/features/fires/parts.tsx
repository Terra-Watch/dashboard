import { statusName, confirmedByPerson, type Fire, type Status } from './model';
import { useTt } from '../forecast/tt';

export { useTt, type Tt } from '../forecast/tt';

/** The leading mark of a status chip (BUILD_SPEC 2.25): filled square = growing, rotated dashed square = new, open square = steady, hatched = probably out. */
export function StatusMark({ status }: { status: Status }) {
  return (
    <svg className="sw" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" style={{ width: 14, height: 14 }}>
      {status === 'growing' && <rect x="3" y="3" width="8" height="8" fill="var(--c-ink)" />}
      {status === 'new' && <rect x="3.5" y="3.5" width="7" height="7" fill="none" stroke="var(--unconf)" strokeWidth="1.6" strokeDasharray="2 1.3" transform="rotate(45 7 7)" />}
      {status === 'steady' && <rect x="3" y="3" width="8" height="8" fill="none" stroke="var(--c-ink)" strokeWidth="1.5" />}
      {status === 'out' && <rect x="3" y="3" width="8" height="8" fill="url(#sp-look)" stroke="var(--c-ink2)" strokeWidth="1" />}
    </svg>
  );
}

/** Status by a mark and a word, never by colour alone; "not confirmed" until a person marks the fire. */
export function StatusChip({ f }: { f: Pick<Fire, 'status' | 'kind' | 'mark'> }) {
  const tt = useTt();
  return <span className={`chip${confirmedByPerson(f) ? '' : ' unc'}`}><StatusMark status={f.status} /><b>{statusName(f.status, tt)}</b>{confirmedByPerson(f) ? null : <span>{tt('fires.unconfirmed', 'not confirmed')}</span>}</span>;
}
