import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { api } from '../app/http';
import { signOut } from '../app/session';
import { Button, DocSheet, Msg } from './ground/Form';
import { LightControl } from './ground/LightControl';
import { InstallApp } from './InstallApp';
import { Skeleton } from './Page';

type Me = { id: number; email: string; name: string; role: string; home_state: string | null; scopes: string[]; community?: { slug: string; name: string } | null; communities?: string[] };
const ROLE_LABELS: Record<string, string> = {
  field_crew: 'Range Officer', range_officer: 'Range Officer', control_room_operator: 'Control Room operator', incident_commander: 'Incident commander', officer: 'Control Room officer', admin: 'Administrator', citizen: 'Citizen',
};

/** Who you are signed in as, the same on every role: name, email, role, the states you cover, light, install, password, sign out. */
export function ProfileCard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/api/auth/me') });
  const field = (label: string, value: string) => <div><dt>{label}</dt><dd>{value}</dd></div>;
  return (
    <>
      <DocSheet title={t('profile.you', 'Your account')}>
        {me.isLoading ? <Skeleton lines={3} /> : me.data ? (
          <dl className="facts">
            {field(t('citizen.account.name', 'Name'), me.data.name)}
            {field(t('auth.email', 'Email'), me.data.email)}
            {field(t('profile.role', 'Role'), t(`profile.role_${me.data.role}`, ROLE_LABELS[me.data.role] ?? me.data.role))}
            {field(t('profile.areas', 'Communities you work in'), me.data.communities?.length ? me.data.communities.join(', ') : t('profile.all_areas', 'All communities'))}
            {me.data.community && field(t('profile.community', 'Forest community'), me.data.community.name)}
          </dl>) : <Msg kind="danger">{t('citizen.account.error', 'Your account details could not be loaded.')}</Msg>}
      </DocSheet>
      <DocSheet title={t('citizen.account.display', 'Light')}><LightControl /></DocSheet>
      <DocSheet title={t('profile.app', 'This app')}><InstallApp /></DocSheet>
      <DocSheet title={t('profile.security', 'Sign-in')}>
        <p className="lim">{t('profile.password_body', 'To change your password we send a reset link to your email.')}</p>
        <div className="rowacts">
          <Link to="/forgot" className="btn" style={{ textDecoration: 'none' }}>{t('profile.change_password', 'Change password')}</Link>
          <Button onClick={() => void signOut().then(() => navigate('/', { replace: true }))}>{t('app.signout', 'Sign out')}</Button>
        </div>
      </DocSheet>
    </>
  );
}
