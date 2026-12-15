import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../app/http';
import type { Board, FireDetail, MarkStatus } from './model';

export const useBoard = (includeSingle: boolean) => useQuery({ queryKey: ['fires', includeSingle], retry: false, refetchInterval: 60_000, queryFn: () => api<Board>(`/api/fires?include_single=${includeSingle}`) });
export const useFire = (id: string) => useQuery({ queryKey: ['fire', id], retry: false, refetchInterval: 60_000, queryFn: () => api<FireDetail>(`/api/fires/${id}`) });

export function useCrew() {
  const client = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api<{ created: boolean; incident_id: number }>(`/api/fires/${id}/crew`, { method: 'POST', json: {} }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['fires'] }); void client.invalidateQueries({ queryKey: ['incidents'] }); } });
}

export function useMark() {
  const client = useQueryClient();
  return useMutation({ mutationFn: (v: { id: string; status: MarkStatus; note?: string }) => api<{ fire: string; status: string }>(`/api/fires/${v.id}/mark`, { method: 'POST', json: { status: v.status, note: v.note ?? '' } }),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ['fires'] }); void client.invalidateQueries({ queryKey: ['fire'] }); } });
}

export type Hotspot = { id: number; satellite: string; acq_datetime: string; latitude: number; longitude: number; frp: number | null; confidence: string; forest_state: string | null; age_minutes: number; quality_group?: import('./satelliteGroups').Group | null; quality_p?: number | null; quality_reasons?: string[] | null };
export type Freshness = { source: string; fetched_at: string; age_seconds: number; stale: boolean | null };
/** Every satellite detection of the window, newest first. `enabled` is off while the Fires view is showing. */
export const useDetections = (hours: number, enabled: boolean) => useQuery({ queryKey: ['satellite-page', hours], retry: false, enabled, refetchInterval: 5 * 60_000,
  queryFn: () => api<{ items: Hotspot[]; truncated: boolean; freshness: Freshness; label: string }>(`/api/hotspots?since_hours=${hours}`) });
