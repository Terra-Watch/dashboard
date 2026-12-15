import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authorizedImageUrl } from '../../../lib/api';
import '../citizen.css';

/** The photo on a community post, with a positive-only note about the automatic check. A photo with no mark has simply not been marked; nothing negative is ever said here. */
export function PostPhoto({ url, checked }: { url: string; checked: 'automatic' | 'moderator' | null }) {
  const { t } = useTranslation();
  const [src, setSrc] = useState<string | null>(null); const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false; let objectUrl: string | undefined;
    authorizedImageUrl(url).then(next => { if (cancelled) { URL.revokeObjectURL(next); return; } objectUrl = next; setSrc(next); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);
  return (
    <figure style={{ margin: '8px 0 0' }}>
      {src ? <img src={src} alt={t('citizen.community.photo_alt', 'Photo shared with this post')} className="cz-photo" style={{ maxHeight: 320, objectFit: 'contain' }} />
        : <div className="cz-ph" style={{ width: 160, height: 96 }}>{failed ? t('citizen.photo.failed', 'Photo could not be shown') : t('citizen.photo.loading', 'Loading photo…')}</div>}
      {checked && <figcaption className="cz-lim" style={{ marginTop: 4 }}>{checked === 'moderator'
        ? t('citizen.community.checked_moderator', 'A moderator looked at this photo.')
        : t('citizen.community.checked_auto', 'Automatic photo check: no sign of editing or AI generation found. This does not prove the photo is real.')}</figcaption>}
    </figure>
  );
}
