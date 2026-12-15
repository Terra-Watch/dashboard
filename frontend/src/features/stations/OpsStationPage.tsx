import { useParams } from 'react-router';
import { StationsScreen } from './StationsScreen';

/** One station opened by address (/ops/stations/:id): the same screen with that station chosen. */
export function OpsStationPage() {
  const id = Number(useParams().id);
  return <StationsScreen who="ops" initial={Number.isFinite(id) ? id : null} />;
}
