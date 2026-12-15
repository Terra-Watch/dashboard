import { useQuery } from '@tanstack/react-query';
import { ApiError, api } from '../../app/http';
import type { DayCell, Forecast, ForestShapes, Scene, Typical } from './model';

export type Dates = { dates: string[]; latest: string; mode: 'live' | 'replay'; typical?: Typical; scenes?: Scene[] };

/** The dates that have a forecast, and the forecast for one of them. */
/** A real failure. A 404 only means nothing has been issued. */
export const failed = (e: unknown): boolean => !!e && !(e instanceof ApiError && e.status === 404);
export type Source = 'live' | 'archive';
const base = (source: Source) => (source === 'archive' ? '/api/area-forecast/archive' : '/api/area-forecast');
/** `archive` is the replayed days of 2025, each with the fires that were actually detected that day (for demos and checking). */
export const useDates = (source: Source = 'live') => useQuery({ queryKey: ['area-forecast', source, 'dates'], retry: false, queryFn: () => api<Dates>(`${base(source)}/dates`) });
export const useForecast = (date: string | null, source: Source = 'live') => useQuery({ queryKey: ['area-forecast', source, date], retry: false, staleTime: 5 * 60_000, enabled: date !== null, queryFn: () => api<Forecast>(`${base(source)}/${date}`) });

/** The forest cells of one archived day, from the risk replay (the same model run as the area forecast). Off when the risk layer is switched off on the server. */
export const useDayCells = (day: string | null, enabled: boolean) => useQuery({
  queryKey: ['area-forecast', 'cells', day], retry: false, enabled: enabled && day !== null, staleTime: 10 * 60_000,
  queryFn: async (): Promise<DayCell[]> => {
    const g = await api<{ features: Array<{ geometry: { coordinates: [number, number] }; properties: { forest_frac?: number; state?: string } }> }>(`/api/risk/geojson?target=${day}`);
    return g.features.map(f => ({ lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], forest: f.properties.forest_frac ?? null, state: f.properties.state }));
  },
});

/** Forest outline of every scored cell (a static file, built by forecast/build_forest_shapes.py). The maps fall back to squares while it loads or if it is missing. */
export const useForestShapes = () => useQuery({
  queryKey: ['forest-shapes'], retry: false, staleTime: Infinity, gcTime: Infinity,
  queryFn: async (): Promise<ForestShapes> => { const r = await fetch('/forecast/forest_cells.json'); if (!r.ok) throw new Error('forest shapes'); return r.json(); },
});
