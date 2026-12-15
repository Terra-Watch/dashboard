/** Navigation per product role (docs/redesign/v2/BUILD_SPEC.md 2.2 and 2.3). Pure data so it can be tested without a browser. */
import type { IconName } from './ground/icons';
export type ProductRole = 'citizen' | 'control_room' | 'field';
export type IconId = IconName;
export type NavItem = { id: string; path: string; icon: IconId; labelKey: string; label: string };
/** Destinations that exist only when a setting is on. They are not in NAV, which stays fixed. */
export type Gate = 'scenario' | 'plans';
export type GatedNavItem = NavItem & { gate: Gate };

const STORED_ROLE_TO_PRODUCT: Record<string, ProductRole> = {
  citizen: 'citizen',
  admin: 'control_room', incident_commander: 'control_room', control_room_operator: 'control_room', officer: 'control_room',
  field_crew: 'field', range_officer: 'field',
};

/** The three product roles. Stored role names stay as they are for now; this is the only place that maps them. */
export function productRole(stored: string | null | undefined): ProductRole | null {
  return (stored && STORED_ROLE_TO_PRODUCT[stored]) || null;
}

const item = (id: string, path: string, icon: IconId, label: string): NavItem => ({ id, path, icon, label, labelKey: `rail.${id.replace('-', '_')}` });

/** The rail (desk) order, fixed. Range officers use the same five items on the desk and the phone; the control room's phone bar is TABS_PHONE. */
export const NAV: Record<ProductRole, NavItem[]> = {
  citizen: [
    item('home', '/citizen', 'home', 'Home'), item('near-me', '/citizen/near-me', 'around', 'Near me'), item('report', '/citizen/report', 'report', 'Report'),
    item('community', '/citizen/community', 'community', 'Community'), item('account', '/citizen/account', 'account', 'Account'),
  ],
  control_room: [
    item('queue', '/ops/queue', 'queue', 'Queue'), item('map', '/ops/map', 'map', 'Map'), item('fires', '/ops/fires', 'fires', 'Fires'),
    item('stations', '/ops/stations', 'stations', 'Stations'), item('forecast', '/ops/forecast', 'forecast', 'Forecast'), item('outlook', '/ops/outlook', 'spread', 'Spread outlook'),
    item('around', '/ops/around', 'around', 'Around me'), item('field', '/ops/field', 'field', 'Field teams'), item('notices', '/ops/notices', 'notices', 'Notices'),
  ],
  field: [
    item('tasks', '/field/tasks', 'around', 'Around me'), item('forecast', '/field/forecast', 'forecast', 'Forecast'), item('capture', '/field/capture', 'capture', 'Record'),
    item('stations', '/field/stations', 'stations', 'Stations'), item('more', '/field/more', 'more', 'More'),
  ],
};

/** Control room on a phone: four places and More (derived, not drawn). The rest of the rail goes under More. */
export const PHONE_TABS_CONTROL_ROOM = ['queue', 'map', 'forecast', 'stations'] as const;

/** Extra destinations per role, shown only while their setting is on. */
export const GATED_NAV: Record<ProductRole, GatedNavItem[]> = {
  citizen: [],
  control_room: [{ ...item('plans', '/ops/plans', 'plans', 'Plans'), gate: 'plans' }],
  field: [],
};

/** The items a person sees: the fixed ones, plus the gated ones whose setting is on. */
export function navFor(role: ProductRole, enabled: Partial<Record<Gate, boolean>> = {}): NavItem[] {
  return [...NAV[role], ...GATED_NAV[role].filter(item => enabled[item.gate] === true)];
}

/** What the phone's tab bar shows: the rail items, except that the control room gets four places and More (the rest under More). */
export function phoneTabs(role: ProductRole, enabled: Partial<Record<Gate, boolean>> = {}): { tabs: NavItem[]; more: NavItem[] } {
  const all = navFor(role, enabled);
  if (role !== 'control_room') return { tabs: all, more: [] };
  const ids: readonly string[] = PHONE_TABS_CONTROL_ROOM;
  return { tabs: ids.map(id => all.find(i => i.id === id)!), more: all.filter(i => !ids.includes(i.id)) };
}

/** Which roles already have their new screens. Until a role is built, people land on its existing screens. Remove with the old screens. */
export const BUILT: Record<ProductRole, boolean> = { citizen: true, control_room: true, field: true };
const LEGACY_HOME: Record<ProductRole, string> = { citizen: '/citizen', control_room: '/control-room', field: '/ranger' };
const NEW_HOME: Record<ProductRole, string> = { citizen: '/citizen', control_room: '/ops/queue', field: '/field/tasks' };

export function homePath(role: ProductRole | null, built: Record<ProductRole, boolean> = BUILT): string {
  return role ? (built[role] ? NEW_HOME[role] : LEGACY_HOME[role]) : '/login';
}

/** Where each role's own account page lives. */
export const profilePath = (role: ProductRole | null): string => role === 'citizen' ? '/citizen/account' : role === 'field' ? '/field/me' : role === 'control_room' ? '/ops/me' : '/login';

export function roleOfPath(path: string): ProductRole | null {
  return path.startsWith('/citizen') ? 'citizen' : path.startsWith('/ops') || path.startsWith('/control-room') ? 'control_room' : path.startsWith('/field') || path.startsWith('/ranger') ? 'field' : null;
}

/** The nav item that owns this path (a path under /ops/incidents/12 belongs to the queue; /field/notices and /field/me belong to More). */
export function activeItem(role: ProductRole, path: string): NavItem | undefined {
  const items = [...NAV[role], ...GATED_NAV[role]];
  const own = items.find(i => path === i.path) ?? items.find(i => i.id !== 'home' && path.startsWith(i.path + '/'));   // the citizen home is /citizen itself, so it matches only exactly
  if (own) return own;
  if (role === 'citizen' && path.startsWith('/citizen/reports')) return NAV.citizen[0];                                   // a citizen's own reports are reached from the home screen
  if (role === 'control_room' && path.startsWith('/ops/incidents')) return NAV.control_room[0];
  if (role === 'control_room' && path.startsWith('/ops/satellite')) return NAV.control_room.find(i => i.id === 'fires');
  if (role === 'field' && (path.startsWith('/field/notices') || path.startsWith('/field/me'))) return NAV.field.find(i => i.id === 'more');
  if (role === 'field' && (path.startsWith('/field/satellite') || path.startsWith('/field/fires'))) return NAV.field[0];
  return undefined;
}
