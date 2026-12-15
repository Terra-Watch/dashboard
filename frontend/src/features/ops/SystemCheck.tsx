import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../app/http';
import { Button, CheckRow, DocSheet, MarkChip, type MarkKind } from '../../ui/ground/Form';

type Finding = { level: 'fail' | 'warn' | 'ok'; id: string; title: string; detail: string };
const MARK: Record<Finding['level'], MarkKind> = { fail: 'filled', warn: 'unconf', ok: 'open' };
const WORD = { fail: 'Needs fixing', warn: 'Check', ok: 'Fine' } as const;

/** One button that checks the settings and the services the site depends on, and says in plain words what is wrong. */
export function SystemCheck() {
  const { t } = useTranslation();
  const [deep, setDeep] = useState(false);
  const [run, setRun] = useState(0);
  const result = useQuery({ queryKey: ['diagnostics', run, deep], enabled: run > 0, retry: false, staleTime: 0,
    queryFn: () => api<{ summary: Record<string, number>; findings: Finding[] }>(`/api/ops/diagnostics${deep ? '?deep=true' : ''}`) });
  return (
    <DocSheet title={t('ops.check.title', 'System check')}>
      <p className="lim">{t('ops.check.help', 'Looks for settings that clash, switches left off, and services that do not answer: the things that otherwise only show up when someone hits them.')}</p>
      <div className="rowacts">
        <Button variant="primary" loading={result.isFetching} onClick={() => setRun(value => value + 1)}>{t('ops.check.run', 'Run the check')}</Button>
        <CheckRow label={t('ops.check.deep', 'Also check a test photo with the model (slower)')} checked={deep} onChange={event => setDeep(event.target.checked)} />
      </div>
      {result.isError && <p role="alert">{t('ops.check.failed', 'The check itself could not run. Try again.')}</p>}
      {result.data && (
        <div data-testid="system-check">
          <p style={{ fontWeight: 700 }}>{t('ops.check.summary', { fail: result.data.summary.fail, warn: result.data.summary.warn, defaultValue: '{{fail}} to fix, {{warn}} to look at' })}</p>
          <ul className="dlist" style={{ margin: '6px -18px 0' }}>{result.data.findings.map(item => (
            <li key={item.id}>
              <p className="what"><MarkChip kind={MARK[item.level]}>{WORD[item.level]}</MarkChip></p>
              <p className="big">{item.title}</p><p className="sub">{item.detail}</p>
            </li>))}</ul>
        </div>)}
    </DocSheet>
  );
}
