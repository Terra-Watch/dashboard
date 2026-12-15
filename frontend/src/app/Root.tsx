import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router';
import { ContextBar } from '../ui/ground/ContextBar';
import '../ui/i18n';
import { applyTheme, readTheme } from '../ui/theme';
import { UpdatePrompt } from '../ui/UpdatePrompt';
import { PositionProvider } from '../features/field/Position';
import { StatusPage } from '../features/system/StatusPage';
import { useSession } from './session';
import { homePath } from '../ui/nav';

// Every screen is loaded when it is first opened, so the landing page and sign-in stay small and the map code only loads with a map.
const AcceptInvitePage = lazy(() => import('../features/auth/AcceptInvitePage').then(m => ({ default: m.AcceptInvitePage })));
const RequestAccessPage = lazy(() => import('../features/auth/RequestAccessPage').then(m => ({ default: m.RequestAccessPage })));
const ForgotPage = lazy(() => import('../features/auth/ForgotPage').then(m => ({ default: m.ForgotPage })));
const RegisterPage = lazy(() => import('../features/auth/RegisterPage').then(m => ({ default: m.RegisterPage })));
const ResetPage = lazy(() => import('../features/auth/ResetPage').then(m => ({ default: m.ResetPage })));
const SignInPage = lazy(() => import('../features/auth/SignInPage').then(m => ({ default: m.SignInPage })));
const LandingPage = lazy(() => import('../features/landing/LandingPage').then(m => ({ default: m.LandingPage })));
const AccountPage = lazy(() => import('../features/citizen/AccountPage').then(m => ({ default: m.AccountPage })));
const CitizenLayout = lazy(() => import('../features/citizen/CitizenLayout').then(m => ({ default: m.CitizenLayout })));
const CommunityPage = lazy(() => import('../features/citizen/CommunityPage').then(m => ({ default: m.CommunityPage })));
const MyReportsPage = lazy(() => import('../features/citizen/MyReportsPage').then(m => ({ default: m.MyReportsPage })));
const CitizenHome = lazy(() => import('../features/citizen/CitizenHome').then(m => ({ default: m.CitizenHome })));
const NearMePage = lazy(() => import('../features/citizen/NearMePage').then(m => ({ default: m.NearMePage })));
const ReportDetailPage = lazy(() => import('../features/citizen/ReportDetailPage').then(m => ({ default: m.ReportDetailPage })));
const ReportPage = lazy(() => import('../features/citizen/ReportPage').then(m => ({ default: m.ReportPage })));
const AlertRulesPage = lazy(() => import('../features/ops/AlertRulesPage').then(m => ({ default: m.AlertRulesPage })));
const LogReportPage = lazy(() => import('../features/ops/LogReportPage').then(m => ({ default: m.LogReportPage })));
const PlanListPage = lazy(() => import('../features/operations').then(m => ({ default: m.PlanListPage })));
const PlanPage = lazy(() => import('../features/operations').then(m => ({ default: m.PlanPage })));
const AdminPage = lazy(() => import('../features/ops/AdminPage').then(m => ({ default: m.AdminPage })));
const OpsStationsPage = lazy(() => import('../features/stations/OpsStationsPage').then(m => ({ default: m.OpsStationsPage })));
const OpsStationPage = lazy(() => import('../features/stations/OpsStationPage').then(m => ({ default: m.OpsStationPage })));
const FieldStationsPage = lazy(() => import('../features/stations/FieldPages').then(m => ({ default: m.FieldStationsPage })));
const FieldStationPage = lazy(() => import('../features/stations/FieldPages').then(m => ({ default: m.FieldStationPage })));
const OpsMapPage = lazy(() => import('../features/ops/MapPage').then(m => ({ default: m.OpsMapPage })));
const OpsFieldPage = lazy(() => import('../features/ops/FieldPage').then(m => ({ default: m.OpsFieldPage })));
const OpsIncidentPage = lazy(() => import('../features/ops/IncidentPage').then(m => ({ default: m.OpsIncidentPage })));
const NoticesPage = lazy(() => import('../features/ops/NoticesPage').then(m => ({ default: m.NoticesPage })));
const FiresBoardPage = lazy(() => import('../features/fires/BoardPage').then(m => ({ default: m.FiresBoardPage })));
const FirePage = lazy(() => import('../features/fires/FirePage').then(m => ({ default: m.FirePage })));
// Dev only: every phase 4 component in every state (tests/ground.spec.ts). `import.meta.env.DEV` is false in a production build, so the page and its chunk are not built.
const GroundGallery = import.meta.env.DEV ? lazy(() => import('../features/dev/GroundGallery').then(m => ({ default: m.GroundGallery }))) : null;
const OutlookPage = lazy(() => import('../features/outlook/OutlookPage').then(m => ({ default: m.OutlookPage })));
const BoardPage = lazy(() => import('../features/forecast/BoardPage').then(m => ({ default: m.BoardPage })));
const OpsLayout = lazy(() => import('../features/ops/OpsLayout').then(m => ({ default: m.OpsLayout })));
const QueuePage = lazy(() => import('../features/ops/QueuePage').then(m => ({ default: m.QueuePage })));
const CapturePage = lazy(() => import('../features/field/CapturePage').then(m => ({ default: m.CapturePage })));
const FieldLayout = lazy(() => import('../features/field/FieldLayout').then(m => ({ default: m.FieldLayout })));
const OpsMePage = lazy(() => import('../features/ops/MePage').then(m => ({ default: m.OpsMePage })));
const FieldNoticesPage = lazy(() => import('../features/field/NoticesPage').then(m => ({ default: m.FieldNoticesPage })));
const MePage = lazy(() => import('../features/field/MePage').then(m => ({ default: m.MePage })));
const AroundPage = lazy(() => import('../features/field/AroundPage').then(m => ({ default: m.AroundPage })));
const MorePage = lazy(() => import('../features/field/MorePage').then(m => ({ default: m.MorePage })));

/** While a screen's code loads: the shell's own bar with the loading line, and an empty stage (BUILD_SPEC.md 2.12). */
function Waiting() {
  return <div data-rq-app className="tw-root nav-rail st-loading"><div id="app" className="no-insp"><nav id="nav" aria-label="Sections" /><ContextBar title="" loading /><main id="stage" className="doc"><span className="vh">Loading</span></main></div></div>;
}

/** A redirect that keeps the query the old address carried (for example `?fire=…`) and adds the new `show` value. */
function Moved({ to, show }: { to: string; show: string }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search); params.set('show', show);
  return <Navigate to={`${to}?${params.toString()}`} replace />;
}

/** The installed app starts at `/?source=pwa`. A signed-in person goes straight to their own home; everyone else sees the landing page. */
function PwaStart({ children }: { children: ReactNode }) {
  const { role } = useSession();
  const [params] = useSearchParams();
  return params.get('source') === 'pwa' && role ? <Navigate to={homePath(role)} replace /> : <>{children}</>;
}

/** Patrol planning is built but off until the department agrees how it should work (see docs/design/decisions.md). */
const PATROL_PLANNING = import.meta.env.VITE_FEATURE_PATROL_PLANNING === 'true';
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } } });

/** The one router. Screens that have been rebuilt live here; everything else still renders through the current screens until it is replaced. */
export function Root() {
  useEffect(() => { applyTheme(readTheme(), false); }, []);
  return (
    <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <Suspense fallback={<Waiting />}>
      <Routes>
        <Route path="/" element={<PwaStart><LandingPage /></PwaStart>} />
        {GroundGallery && <Route path="/__ground" element={<GroundGallery />} />}
        <Route path="/login" element={<SignInPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot" element={<ForgotPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/invite/:token" element={<AcceptInvitePage />} />
        <Route path="/request-access" element={<RequestAccessPage />} />
        <Route path="/citizen" element={<CitizenLayout />}>
          <Route index element={<CitizenHome />} />
          <Route path="near-me" element={<NearMePage />} />
          <Route path="report" element={<ReportPage />} />
          <Route path="community" element={<CommunityPage />} />
          <Route path="reports" element={<MyReportsPage />} />
          <Route path="reports/:id" element={<ReportDetailPage />} />
          <Route path="account" element={<AccountPage />} />
        </Route>
        <Route path="/ops" element={<OpsLayout />}>
          <Route index element={<Navigate to="queue" replace />} />
          <Route path="queue" element={<QueuePage />} />
          <Route path="incidents/new" element={<LogReportPage />} />
          <Route path="incidents/:id" element={<OpsIncidentPage />} />
          <Route path="map" element={<OpsMapPage />} />
          <Route path="satellite" element={<Moved to="/ops/fires" show="detections" />} />
          <Route path="around" element={<AroundPage />} />
          <Route path="forecast" element={<BoardPage />} />
          <Route path="fires" element={<FiresBoardPage />} />
          <Route path="fires/:id" element={<FirePage />} />
          <Route path="outlook" element={<OutlookPage />} />
          <Route path="fire-spread" element={<Navigate to="/ops/outlook" replace />} />
          <Route path="stations" element={<OpsStationsPage />} />
          <Route path="stations/:id" element={<OpsStationPage />} />
          <Route path="me" element={<OpsMePage />} />
          <Route path="field" element={<OpsFieldPage />} />
          <Route path="notices" element={<NoticesPage />} />
          <Route path="admin" element={<AdminPage />} />
          <Route path="alert-rules" element={<AlertRulesPage />} />
          {PATROL_PLANNING && <><Route path="plans" element={<PlanListPage />} /><Route path="plans/new" element={<PlanPage />} /></>}
        </Route>
        <Route path="/app/whatif" element={<Navigate to="/ops/outlook" replace />} />
        <Route path="/field" element={<PositionProvider><FieldLayout /></PositionProvider>}>
          <Route index element={<Navigate to="tasks" replace />} />
          <Route path="tasks/:id?" element={<AroundPage />} />
          <Route path="forecast" element={<BoardPage />} />
          <Route path="map" element={<Navigate to="/field/tasks" replace />} />
          <Route path="capture" element={<CapturePage />} />
          <Route path="fires" element={<Moved to="/field/tasks" show="fires" />} />
          <Route path="stations" element={<FieldStationsPage />} />
          <Route path="stations/:id" element={<FieldStationPage />} />
          <Route path="satellite" element={<Moved to="/field/tasks" show="heat" />} />
          <Route path="more" element={<MorePage />} />
          <Route path="notices" element={<FieldNoticesPage />} />
          <Route path="me" element={<MePage />} />
        </Route>
        <Route path="/community" element={<Navigate to="/citizen/community" replace />} />
        <Route path="/community/archive" element={<Navigate to="/citizen/community" replace />} />
        <Route path="/ranger/*" element={<Navigate to="/field/tasks" replace />} />
        <Route path="/control-room/*" element={<Navigate to="/ops/queue" replace />} />
        <Route path="/control-room" element={<Navigate to="/ops/queue" replace />} />
        <Route path="/staff/login" element={<Navigate to="/login" replace />} />
        <Route path="/citizen/login" element={<Navigate to="/login" replace />} />
        <Route path="/citizen/register" element={<Navigate to="/register" replace />} />
        <Route path="/offline" element={<StatusPage kind="offline" />} />
        <Route path="/session-expired" element={<StatusPage kind="session_expired" />} />
        <Route path="*" element={<StatusPage kind="not_found" />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
    <UpdatePrompt />
    </QueryClientProvider>
  );
}
