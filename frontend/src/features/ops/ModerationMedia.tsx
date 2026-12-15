import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { API } from '../../app/config';
import { getAuthToken } from '../../lib/sessionAuth';
import { presentCommunityAssessment, type CommunityImageAssessment } from '../../lib/assessmentPresentation';

export type ModerationImage = { id: number | string; url: string; width?: number | null; height?: number | null };

type State = { status: 'loading' } | { status: 'ready'; url: string } | { status: 'error' };

/** Loads a protected community image with the moderator's credentials. Credentials are only sent to the API's own origin. */
function useProtectedImage(url: string): { state: State; retry: () => void } {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false; let objectUrl: string | undefined;
    setState({ status: 'loading' });
    void (async () => {
      try {
        const apiOrigin = new URL(API || '/', window.location.href).origin;
        const target = new URL(url, new URL(API || '/', window.location.href));
        if (target.origin !== apiOrigin) throw new Error('foreign origin');
        const headers = new Headers(); const token = await getAuthToken(); if (token) headers.set('Authorization', `Bearer ${token}`);
        const response = await fetch(target.href, { headers, credentials: 'include' });
        if (!response.ok) throw new Error(String(response.status));
        objectUrl = URL.createObjectURL(await response.blob());
        if (cancelled) { URL.revokeObjectURL(objectUrl); return; }
        setState({ status: 'ready', url: objectUrl });
      } catch { if (!cancelled) setState({ status: 'error' }); }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url, attempt]);
  return { state, retry: () => setAttempt(n => n + 1) };
}

/** A community image in the moderation queue with its advisory media check. Never uses fire or smoke wording. */
export function ModerationMedia({ image, assessment }: { image: ModerationImage; assessment?: CommunityImageAssessment | null }) {
  const { t } = useTranslation();
  const { state, retry } = useProtectedImage(image.url);
  const p = presentCommunityAssessment(assessment, t);
  return (
    <div className="dbody" style={{ padding: 0 }} data-testid="moderation-media">
      {state.status === 'loading' && <div className="skel" style={{ height: 160 }} role="status" aria-label={t('ops.moderation.image_loading', 'Loading image')} />}
      {state.status === 'ready' && <img src={state.url} alt={t('ops.moderation.image_alt', 'Image attached to this post')} className="photoimg" />}
      {state.status === 'error' && (
        <div role="alert" className="msg"><span className="mk" aria-hidden="true">!</span><div><p>{t('ops.moderation.image_failed', 'The image could not be loaded.')}</p>
          <button type="button" onClick={retry} className="tbtn sm" style={{ marginTop: 6 }}>{t('citizen.retry', 'Try again')}</button></div></div>
      )}
      <div className={`msg${p.tone === 'concern' ? ' warn' : ''}`} data-testid="community-assessment" data-tone={p.tone}>
        <span className="mk" aria-hidden="true">{p.tone === 'concern' ? '!' : 'i'}</span>
        <div>
          <p style={{ fontWeight: 700 }}>{t('ops.moderation.media_check', 'Image check')}: <span data-testid="community-assessment-status">{p.headline}</span>{p.reason ? ` · ${p.reason}` : ''}</p>
          {p.recommendation && <p>{p.recommendation}</p>}
          {p.indications.length > 0 && <ul className="sub">{p.indications.map(line => <li key={line.key}>{line.label}: {line.value}</li>)}</ul>}
          {p.qualityWarnings.length > 0 && <ul className="sub" style={{ listStyle: 'disc', paddingLeft: 18 }}>{p.qualityWarnings.map(text => <li key={text}>{text}</li>)}</ul>}
          {p.limitations.length > 0 && <ul className="sub" style={{ listStyle: 'disc', paddingLeft: 18 }}>{p.limitations.map(text => <li key={text}>{text}</li>)}</ul>}
          <p className="sub" data-testid="community-advisory">{p.advisoryLine}</p>
        </div>
      </div>
    </div>
  );
}
