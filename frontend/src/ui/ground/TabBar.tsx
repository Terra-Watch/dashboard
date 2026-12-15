import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { Icon } from './icons';
import { CountBadge, type Badge } from './Rail';
import type { NavItem } from '../nav';

type Props = { tabs: NavItem[]; more: NavItem[]; currentId?: string; label: (item: NavItem) => string; badges: Record<string, Badge | undefined>; moreLabel: string };

/** N1 on the phone: five flat tabs, a 3 px rule on top of the current one. With `more` items the last tab opens a list instead of a page (control room, derived). */
export function TabBar({ tabs, more, currentId, label, badges, moreLabel }: Props) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const onDown = (event: PointerEvent) => { if (!(event.target as Element).closest('#more-list, #more-btn')) setOpen(false); };
    window.addEventListener('keydown', onKey); window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [open]);
  const moreActive = more.some(item => item.id === currentId);
  return (
    <nav id="nav" aria-label="Sections">
      {tabs.map(item => {
        const badge = badges[item.id];
        return (
          <Link key={item.id} to={item.path} className="nv" aria-current={currentId === item.id ? 'page' : undefined}>
            <Icon name={item.icon} /><span className="lb">{label(item)}</span>
            {badge && <CountBadge count={badge.count} kind={badge.kind} label={`${badge.count} ${badge.kind === 'check' ? 'to check' : 'waiting'}`} />}
          </Link>
        );
      })}
      {more.length > 0 && (
        <>
          <button ref={button} id="more-btn" type="button" className="nv" aria-expanded={open} aria-controls="more-list" aria-current={moreActive ? 'page' : undefined} onClick={() => setOpen(value => !value)}>
            <Icon name="more" /><span className="lb">{moreLabel}</span>
          </button>
          <div id="more-list" role="dialog" aria-label={moreLabel} className={`pop more${open ? ' open' : ''}`}>
            {more.map(item => <Link key={item.id} to={item.path} className="it" aria-current={currentId === item.id ? 'page' : undefined}><Icon name={item.icon} />{label(item)}</Link>)}
          </div>
        </>
      )}
    </nav>
  );
}
