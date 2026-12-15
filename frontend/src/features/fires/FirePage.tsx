import { useParams } from 'react-router';
import { FiresScreen } from './FiresScreen';

/** `/ops/fires/:id`: the same screen with that fire chosen. */
export const FirePage = () => <FiresScreen initial={useParams().id ?? null} />;
