import { useTranslation } from 'react-i18next';
import { DocPage, DocSheet } from '../../ui/ground/Form';
import { PushToggle } from '../citizen/PushToggle';
import { ProfileCard } from '../../ui/ProfileCard';

/** The Control Room operator's own page. Region and shift tools stay on the queue; this is who you are and how the app behaves for you. */
export function OpsMePage() {
  const { t } = useTranslation();
  return <DocPage><ProfileCard /><DocSheet title={t('staff.push.title', 'Alerts on this device')}><PushToggle staff /></DocSheet></DocPage>;
}
