import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '../../app/http';
import { buildQueue, needsYou, type QAssignment, type QStation } from './queueModel';
import { useIncidents, useOpsRegion, useOpsSettings, type Incident } from './useOps';
import type { Detection } from './hotspotClusters';

const MUTE_KEY = 'tw_queue_muted';   // same key and rule as QueuePage: a muted row leaves the count on this device
const readMuted = (): Set<string> => {
  try { const now = Date.now(); return new Set(Object.entries(JSON.parse(localStorage.getItem(MUTE_KEY) ?? '{}') as Record<string, number>).filter(([, until]) => until > now).map(([key]) => key)); } catch { return new Set(); }
};

/** How many queue items need a person: the number the rail badge shows. Same queries and keys as the Queue screen, so one request serves both. */
export function useQueueCount(enabled: boolean): number {
  const region = useOpsRegion();
  const incidents = useIncidents(enabled);
  const settings = useOpsSettings(enabled);
  const assignments = useQuery({ queryKey: ['ops-assignments'], queryFn: () => api<{ items: QAssignment[] }>('/api/control-room/assignments'), refetchInterval: 30_000, enabled });
  const stations = useQuery({ queryKey: ['ops-queue-stations'], retry: false, refetchInterval: 60_000, enabled, queryFn: () => api<{ items: QStation[] }>('/api/stations') });
  const hotspots = useQuery({ queryKey: ['ops-queue-hotspots'], retry: false, refetchInterval: 5 * 60_000, enabled, queryFn: () => api<{ items: Detection[] }>('/api/hotspots?since_hours=24') });
  return useMemo(() => {
    if (!enabled) return 0;
    try {
      const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? value : []);   // a badge must never take the shell down, whatever shape came back
      const built = buildQueue({
        incidents: list<Incident>(incidents.data).filter(item => !region || item.community_slug === region),
        assignments: list<QAssignment>(assignments.data?.items).filter(item => !region || item.community_slug === region),
        stations: list<QStation>(stations.data?.items), detections: list<Detection>(hotspots.data?.items), corroboration: settings.data?.corroboration ?? null, muted: readMuted(),
      });
      return needsYou(built);
    } catch { return 0; }
  }, [enabled, incidents.data, assignments.data, stations.data, hotspots.data, settings.data, region]);
}
