import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { api } from '../../app/http';
import { useQueueCount } from '../../features/ops/queueCount';
import { useOpsSettings } from '../../features/ops/useOps';
import { toCheckCount, type StationsResponse } from '../../features/stations/model';
import { ErrorBoundary } from '../ErrorBoundary';
import { Inbox, useUnread } from '../Inbox';
import { activeItem, homePath, navFor, phoneTabs, type NavItem, type ProductRole } from '../nav';
import { AccountMenu } from './AccountMenu';
import { ContextBar } from './ContextBar';
import { Patterns } from './Patterns';
import { Rail, type Badge } from './Rail';
import { TabBar } from './TabBar';

const PHONE_QUERY = '(max-width: 700px)';
const subscribePhone = (cb: () => void) => { const mq = window.matchMedia(PHONE_QUERY); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb); };
/** True at the concept's phone breakpoint (700 px): the rail becomes the tab bar. */
export const usePhone = () => useSyncExternalStore(subscribePhone, () => window.matchMedia(PHONE_QUERY).matches, () => false);

const subscribeOnline = (cb: () => void) => { window.addEventListener('online', cb); window.addEventListener('offline', cb); return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); }; };
const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

/** Screens that are not rail items but still need a name in the context bar. */
const EXTRA_TITLES: Array<[string, string]> = [['/ops/me', 'My account'], ['/field/me', 'My account'], ['/ops/admin', 'People'], ['/ops/alert-rules', 'Alert rules'], ['/field/notices', 'Notices'], ['/citizen/reports', 'My reports'], ['/ops/plans', 'Patrol plans'], ['/ops/incidents/new', 'Log a report'], ['/ops/incidents', 'Incident']];


/* ---- screen slots ------------------------------------------------------------------------------------------------------------
 * A screen with a map (Forecast, and later Around me, Spread outlook, Stations) draws into the shell's places instead of owning a page:
 *   - its children fill `main#stage` edge to edge (the map, banner and toast);
 *   - `<ShellSlots reading={<Sheet>..</Sheet>} section={..} ctx={..} chips={..} meta=".." loading />` puts the reading into the grid cell on the right
 *     (the bottom sheet on a phone, which draws the section itself), the ground section under the stage, the controls into the context bar
 *     and the chips at its right. A screen that does not use it is a document screen: padded, scrolling, no reading column.
 * The slots are portals into elements the shell always renders (display: contents), so the grid places them and the screen keeps its own state. */
type Registered = { reading: boolean; section: boolean; meta?: string; loading?: boolean; cls?: string };
type Slots = { reading: HTMLElement | null; section: HTMLElement | null; ctx: HTMLElement | null; chips: HTMLElement | null; register: (value: Registered | null) => void };
const SlotsContext = createContext<Slots | null>(null);

type SlotProps = { reading?: ReactNode; section?: ReactNode; ctx?: ReactNode; chips?: ReactNode; meta?: string; loading?: boolean; /** A class for the shell root (Around me sets `scr-around`: a taller phone peek and the legend above it). */ cls?: string };
export function ShellSlots({ reading, section, ctx, chips, meta, loading, cls }: SlotProps) {
  const slots = useContext(SlotsContext);
  const phone = usePhone();
  const has = { reading: reading !== undefined, section: section !== undefined && !phone };
  const register = slots?.register;
  useLayoutEffect(() => { register?.({ ...has, meta, loading, cls }); }, [register, has.reading, has.section, meta, loading, cls]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => () => register?.(null), [register]);
  if (!slots) return null;
  return (
    <>
      {ctx && slots.ctx && createPortal(ctx, slots.ctx)}
      {chips && slots.chips && createPortal(chips, slots.chips)}
      {reading && slots.reading && createPortal(reading, slots.reading)}
      {has.section && slots.section && createPortal(section, slots.section)}
    </>
  );
}

type Props = {
  role: ProductRole; user: { name: string; role: string }; pending?: number; onSignOut: () => void; loading?: boolean; children: ReactNode;
};

/** The one shell for all three roles (concept A: rail on the desk, tab bar on the phone, one 52 px context bar, no top header). */
export function Shell({ role, user, pending = 0, onSignOut, loading, children }: Props) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const phone = usePhone();
  const online = useOnline();
  const [inboxOpen, setInboxOpen] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const h1 = useRef<HTMLHeadingElement>(null);
  const [screen, setScreen] = useState<Registered | null>(null);
  const [els, setEls] = useState<{ reading: HTMLElement | null; section: HTMLElement | null; ctx: HTMLElement | null; chips: HTMLElement | null }>({ reading: null, section: null, ctx: null, chips: null });
  // stable callback refs: an inline function would be called with null and the node again on every render
  const slot = useMemo(() => {
    const at = (name: 'reading' | 'section' | 'ctx' | 'chips') => (node: HTMLElement | null) => { if (node) setEls(prev => (prev[name] === node ? prev : { ...prev, [name]: node })); };
    return { reading: at('reading'), section: at('section'), ctx: at('ctx'), chips: at('chips') };
  }, []);

  const settings = useOpsSettings(role === 'control_room');
  const gates = { scenario: role === 'control_room' && settings.data?.scenario_enabled === true, plans: role === 'control_room' && import.meta.env.VITE_FEATURE_PATROL_PLANNING === 'true' };
  const items = navFor(role, gates);
  const current = activeItem(role, pathname);
  const label = (item: NavItem) => t(item.labelKey, item.label);

  const queue = useQueueCount(role === 'control_room');
  const stations = useQuery({ queryKey: ['stations', 'all'], retry: false, refetchInterval: 15_000, enabled: role !== 'citizen', queryFn: () => api<StationsResponse>('/api/stations') });
  const toCheck = toCheckCount(stations.data?.items ?? []);   // check tone only: silent and watch stations never count
  const badges: Record<string, Badge | undefined> = { queue: { count: queue }, stations: { count: toCheck, kind: 'check' } };
  const unread = useUnread();

  // After each navigation move focus to the screen's title (the stage when the title is hidden on a phone), so keyboard and screen-reader users start at the top.
  useEffect(() => {
    const title = h1.current;
    (title && title.offsetParent !== null ? title : stage.current)?.focus({ preventScroll: true });
    stage.current?.scrollTo?.(0, 0);
  }, [pathname]);

  const title = current ? label(current) : EXTRA_TITLES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? '';
  const account = <AccountMenu role={role} name={user.name} isAdmin={user.role === 'admin'} unread={unread} onNotifications={() => setInboxOpen(true)} onSignOut={onSignOut} place={phone ? 'bar' : 'rail'} />;
  const foot = (
    <>
      <span className="conn" title={online ? 'Online' : 'Offline'}><i /><span className="vh">{online ? 'Online' : 'Offline'}</span></span>
      {pending > 0 && <span className="ct" aria-label={`${pending} waiting to send`}>{pending}</span>}
      {account}
    </>
  );
  const chips = (
    <>
      {!online && <span className="chip offl"><b>Offline</b>{pending > 0 ? `${pending} waiting to send` : ''}</span>}
      {online && pending > 0 && <span className="chip offl"><b>{pending}</b>waiting to send</span>}
      <span ref={slot.chips} style={{ display: 'contents' }} />
      {phone && role !== 'field' && account}
    </>
  );
  const isLoading = loading || screen?.loading;

  return (
    <div data-rq-app data-role={role} className={`tw-root nav-rail bot-strip${screen?.cls ? ` ${screen.cls}` : ''}${online ? '' : ' offline'}${isLoading ? ' st-loading' : ''}`}>
      <a href="#stage" className="skip">Skip to the content</a>
      <Patterns />
      <div id="app" className={screen?.reading ? undefined : 'no-insp'}>
        {phone
          ? <TabBar {...phoneTabs(role, gates)} currentId={current?.id} label={label} badges={badges} moreLabel={t('rail.more', 'More')} />
          : <Rail items={items} currentId={current?.id} home={homePath(role)} label={label} badges={badges} foot={foot} />}
        <ContextBar title={title} meta={screen?.meta} chips={chips} loading={isLoading} h1Ref={h1}>
          <span ref={slot.ctx} style={{ display: 'contents' }} />
        </ContextBar>
        <SlotsContext.Provider value={{ ...els, register: setScreen }}>
          <main id="stage" ref={stage} tabIndex={-1} className={screen ? undefined : 'doc'}><div className={screen ? 'stage-in' : 'doc-in'}><ErrorBoundary key={pathname}>{children}</ErrorBoundary></div></main>
        </SlotsContext.Provider>
        <div ref={slot.reading} style={{ display: 'contents' }} />
        <div ref={slot.section} style={{ display: 'contents' }} />
      </div>
      <Inbox role={role} open={inboxOpen} onOpenChange={setInboxOpen} />
    </div>
  );
}
