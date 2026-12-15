import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './icons';
import type { NavItem } from '../nav';
import { BrandMarkPaths } from '../../components/Brand';

/** TW Monogram, colour version (D-016). */
export function BrandMark() {
  return <svg viewBox="0 0 16 16" aria-hidden="true"><BrandMarkPaths /></svg>;
}

export type Badge = { count: number; kind?: 'check' };
/** Square count badge. "to check" is the dashed blue one (not confirmed by a person); hidden at 0. */
export function CountBadge({ count, kind, label }: { count: number; kind?: 'check'; label: string }) {
  return count > 0 ? <span className={`ct ${kind ?? ''}`.trim()} aria-label={label}>{count > 99 ? '99+' : count}</span> : null;
}

type RailProps = { items: NavItem[]; currentId?: string; home: string; label: (item: NavItem) => string; badges: Record<string, Badge | undefined>; foot: ReactNode };

/** N1 on the desk: a column of square stations, label under icon, a 3 px rule where you are. */
export function Rail({ items, currentId, home, label, badges, foot }: RailProps) {
  return (
    <nav id="nav" aria-label="Sections">
      <Link to={home} className="brand" aria-label="TerraWatch"><BrandMark /><span>TerraWatch</span></Link>
      {items.map(item => {
        const badge = badges[item.id];
        return (
          <Link key={item.id} to={item.path} className="nv" aria-current={currentId === item.id ? 'page' : undefined}>
            <Icon name={item.icon} /><span className="lb">{label(item)}</span>
            {badge && <CountBadge count={badge.count} kind={badge.kind} label={`${badge.count} ${badge.kind === 'check' ? 'to check' : 'waiting'}`} />}
          </Link>
        );
      })}
      <div className="nav-foot">{foot}</div>
    </nav>
  );
}
