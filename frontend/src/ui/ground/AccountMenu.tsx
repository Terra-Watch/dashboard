import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { useCommunities } from '../../lib/community';
import { setOpsRegion, useOpsRegion } from '../../features/ops/useOps';
import { profilePath, type ProductRole } from '../nav';
import { CountBadge } from './Rail';
import { LightControl } from './LightControl';

const ROLE_WORDS: Record<ProductRole, string> = { control_room: 'Control room', field: 'Range officer', citizen: 'Citizen' };

/** Initials on the account box: "CR" and "RO" for staff, the person's own initials for citizens. */
export function initialsFor(role: ProductRole, name: string): string {
  if (role === 'control_room') return 'CR';
  if (role === 'field') return 'RO';
  const letters = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]!.toUpperCase()).join('');
  return letters || '?';
}

function RegionField() {
  const region = useOpsRegion();
  const communities = useCommunities();
  return (
    <label className="it">
      <span>Community</span>
      <select value={region} onChange={event => setOpsRegion(event.target.value)} data-it className="fld-sel">
        <option value="">All communities</option>
        {(communities.data?.items ?? []).map(c => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
    </label>
  );
}

type Props = { role: ProductRole; name: string; isAdmin: boolean; unread: number; onNotifications: () => void; onSignOut: () => void; place: 'rail' | 'bar' };

/** The account box and its menu (derived, not drawn): who you are, the light, notifications, your account, and for the control room the community, rules and people. */
export function AccountMenu({ role, name, isAdmin, unread, onNotifications, onSignOut, place }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', onDown); return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  useEffect(() => { if (open) root.current?.querySelector<HTMLElement>('[data-it]')?.focus(); }, [open]);

  function onKey(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); trigger.current?.focus(); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = [...(root.current?.querySelectorAll<HTMLElement>('[data-it]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (event.target instanceof HTMLSelectElement) return;   // arrows change the choice in a select
    event.preventDefault();
    items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  }

  const close = () => setOpen(false);
  return (
    <div ref={root} className={`acct ${place}`} onKeyDown={onKey}>
      <button ref={trigger} type="button" className="who" aria-haspopup="dialog" aria-expanded={open} aria-controls="account-pop" aria-label={`Account, ${name}`} title={name} onClick={() => setOpen(value => !value)}>
        {initialsFor(role, name)}
        <CountBadge count={unread} label={`${unread} unread`} />
      </button>
      <div id="account-pop" role="dialog" aria-label="Account" className={`pop acct-pop ${place}${open ? ' open' : ''}`}>
        <h4>{name}</h4>
        <p>{ROLE_WORDS[role]}</p>
        <h4>Light</h4>
        <div className="pad"><LightControl /></div>
        <button type="button" data-it className="it" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} onClick={() => { close(); onNotifications(); }}>Notifications{unread > 0 && <span className="ct" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</button>
        <Link to={profilePath(role)} data-it className="it" onClick={close}>My account</Link>
        {role === 'control_room' && <Link to="/ops/alert-rules" data-it className="it" onClick={close}>Alert rules</Link>}
        {role === 'control_room' && isAdmin && <Link to="/ops/admin" data-it className="it" onClick={close}>People</Link>}
        {role === 'control_room' && <RegionField />}
        <button type="button" data-it className="it" onClick={() => { close(); onSignOut(); }}>Sign out</button>
      </div>
    </div>
  );
}
