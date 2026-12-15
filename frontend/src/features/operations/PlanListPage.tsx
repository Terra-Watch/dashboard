import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../lib/api';
import { DocPage, DocSheet, MarkChip, Msg } from '../../ui/ground/Form';

type Plan = { id: number; plan_date: string; region: string; teams: number; priority_cells: number; status: string };

/** Saved patrol plans (flagged feature). A document list. */
export function PlanListPage() {
  const [plans, setPlans] = useState<Plan[] | null>(null); const [error, setError] = useState('');
  useEffect(() => { api<Plan[]>('/api/plans').then(setPlans).catch(reason => setError(reason instanceof Error ? reason.message : 'Plans could not be loaded.')); }, []);
  return (
    <DocPage intro="Review saved plans or create a new one using available historical information.">
      <div className="rowacts"><Link to="/ops/plans/new" className="tbtn pri">New patrol plan</Link></div>
      {error && <Msg kind="danger">{error} Please try again later.</Msg>}
      <DocSheet flush title="Plans for teams in the field">
        {!plans && !error && <p className="empty" role="status">Loading patrol plans…</p>}
        {plans && !plans.length && <p className="empty">No patrol plans have been saved.</p>}
        {plans?.length ? <ul className="dlist">{plans.map(plan => <li key={plan.id}><p className="big">{plan.plan_date}</p><p className="sub">{plan.region} · {plan.teams} teams · {plan.priority_cells} areas</p><p className="what"><MarkChip kind="open">{plan.status}</MarkChip></p></li>)}</ul> : null}
      </DocSheet>
    </DocPage>
  );
}
