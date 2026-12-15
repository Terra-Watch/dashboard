import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { signOut, useSession } from '../../app/session';
import { Shell } from '../../ui/ground/Shell';
import { homePath } from '../../ui/nav';

export function OpsLayout() {
  const { t } = useTranslation();
  const { user, role } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (role !== 'control_room') return <main data-rq-app className="mx-auto max-w-xl p-8"><h1 className="text-2xl">{t('ops.wrong_area', 'This area is for Control Room staff.')}</h1><p className="mt-3"><Link className="font-semibold underline" to={homePath(role)}>{t('citizen.go_home', 'Go to your workspace')}</Link></p></main>;
  return <Shell role="control_room" user={user} onSignOut={() => void signOut().then(() => navigate('/', { replace: true }))}><Outlet /></Shell>;
}
