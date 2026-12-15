import { useParams } from 'react-router';
import { StationsScreen } from './StationsScreen';

/** Stations for the range officer: the same screen as the control room's (map, masts, reading as a bottom sheet), without the way to create a check. Position is taken only when the ranger taps. Illustrative: none is deployed. */
export const FieldStationsPage = () => <StationsScreen who="field" />;
export function FieldStationPage() {
  const id = Number(useParams().id);
  return <StationsScreen who="field" initial={Number.isFinite(id) ? id : null} />;
}
