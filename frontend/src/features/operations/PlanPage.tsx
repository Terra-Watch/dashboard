import { useState } from 'react';
import { api } from '../../lib/api';
import { Button, DocPage, DocSheet, Msg, SelectField, TextField } from '../../ui/ground/Form';

type Route = { stops: Array<{ cell_id: number; state: string; band: string }>; travel_times_available: boolean };

/** Patrol plan brief and stop sequence (flagged feature). Behaviour unchanged. */
export function PlanPage() {
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [routing, setRouting] = useState(false);
  const [planId, setPlanId] = useState<number | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState('');
  const [date, setDate] = useState('2024-06-18');
  const [region, setRegion] = useState('All six states');
  const [teams, setTeams] = useState(1);
  const [cells, setCells] = useState(50);

  async function save() {
    setError(''); setSaved(false); setSaving(true);
    try {
      const result = await api<{ id: number }>('/api/plans', { method: 'POST', body: JSON.stringify({ date, region, teams, priority_cells: cells }) });
      setPlanId(result.id); setSaved(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The plan could not be saved.'); }
    finally { setSaving(false); }
  }

  async function generateRoute() {
    if (!planId) return;
    setError(''); setRouting(true);
    try { setRoute(await api<Route>(`/api/plans/${planId}/route`, { method: 'POST' })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'A route could not be generated.'); }
    finally { setRouting(false); }
  }

  return (
    <DocPage intro="Save the brief, then generate a priority stop sequence when a real forecast exists. Travel times require a connected routing service.">
      <DocSheet title="Move teams to priority cells">
        <div className="fgrid c2">
          <TextField label="Date" type="date" min="2023-01-01" max="2024-12-31" value={date} onChange={event => setDate(event.target.value)} />
          <SelectField label="Region" value={region} onChange={event => setRegion(event.target.value)}><option>All six states</option><option>Odisha</option><option>Chhattisgarh</option></SelectField>
          <TextField label="Teams" type="number" min="1" value={teams} onChange={event => setTeams(Number(event.target.value))} />
          <TextField label="Priority cells" type="number" min="20" max="200" value={cells} onChange={event => setCells(Number(event.target.value))} />
        </div>
        <div className="rowacts">
          <Button disabled={!planId || routing || saving} onClick={() => void generateRoute()}>{routing ? 'Generating…' : 'Generate stop sequence'}</Button>
          <Button variant="primary" disabled={saving || routing} onClick={() => void save()}>{saving ? 'Saving…' : 'Save draft'}</Button>
        </div>
      </DocSheet>
      {error && <Msg kind="danger">{error}</Msg>}
      {saved && <Msg kind="success">Plan draft saved.</Msg>}
      <DocSheet flush title="Stop sequence">
        {!route && <p className="empty">No stop sequence generated yet. A real forecast is required.</p>}
        {route && <><ul className="dlist">{route.stops.map((stop, index) => <li key={stop.cell_id}><p className="big">Stop {index + 1} · Cell {stop.cell_id}</p><p className="sub">{stop.state} · {stop.band}</p></li>)}</ul><p className="lim" style={{ padding: '10px 18px 14px' }}>Travel times are unavailable; confirm access and sequence in the field.</p></>}
      </DocSheet>
    </DocPage>
  );
}
