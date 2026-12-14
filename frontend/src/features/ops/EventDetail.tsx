import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../app/http';
import { ageText } from '../../ui/ladder';
import { fireName, happenedWords, nearestWords, type Fire } from '../fires/model';
import { NEWS_TYPE, openLinks, sceneImage, type NewsItem } from './eventFeed';

/** Days a satellite passed over the point, and the picture of the chosen day. Starts on the newest day that is mostly clear. */
function SceneStrip({ lat, lon }: { lat: number; lon: number }) {
  const { t } = useTranslation();
  const scenes = useQuery({ queryKey: ['scenes', lat.toFixed(3), lon.toFixed(3)], retry: false, staleTime: 60 * 60_000, queryFn: () => api<{ items: Array<{ date: string; cloud: number }> }>(`/api/ops/events/scenes?lat=${lat}&lon=${lon}`) });
  const [chosen, setChosen] = useState<string | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const items = scenes.data?.items ?? [];
  const day = items.find(x => x.date === chosen) ?? items.find(x => x.cloud <= 30) ?? items[0];
  return <section aria-label={t('map.scenes', 'Satellite pictures')} className="space-y-2 border-t border-line pt-3">
    <h3 className="text-sm font-bold">{t('map.scenes', 'Satellite pictures')}</h3>
    {scenes.isLoading && <p role="status" className="text-sm text-ink-muted">{t('map.scenes_loading', 'Looking for satellite passes…')}</p>}
    {scenes.isError && <p role="status" className="text-sm text-ink-muted">{t('map.scenes_off', 'Satellite pictures are not available right now.')}</p>}
    {scenes.data && !items.length && <p className="text-sm text-ink-muted">{t('map.scenes_none', 'No satellite pass in the last 90 days.')}</p>}
    {day && <>
      <div role="group" aria-label={t('map.scene_dates', 'Satellite pass dates')} className="flex gap-1 overflow-x-auto pb-1">{items.map(x => <button key={x.date} type="button" aria-pressed={x.date === day.date} onClick={() => setChosen(x.date)} className={'min-h-11 shrink-0 rounded-rq border px-2 text-xs ' + (x.date === day.date ? 'border-action bg-action text-on-action' : 'border-line text-ink-muted')}><span className="block font-semibold">{x.date.slice(5)}</span><span>{t('map.cloud_pct', '{{n}}% cloud', { n: x.cloud })}</span></button>)}</div>
      {broken === day.date ? <p role="status" className="text-sm text-ink-muted">{t('map.scene_missing', 'No picture for this day yet.')}</p>
        : <img src={sceneImage(lat, lon, day.date)} onError={() => setBroken(day.date)} alt={t('map.scene_alt', 'Satellite picture around the point on {{date}}', { date: day.date })} className="aspect-[640/416] w-full rounded-rq bg-surface-2 object-cover" />}
      <p className="text-xs text-ink-muted">{t('map.scene_note', 'Sentinel-2 at 30 m from NASA GIBS. Cloud share is for the wider scene. A blank picture means the day is not processed yet. A picture does not confirm a fire.')}</p>
    </>}
    <p className="flex flex-wrap gap-x-3 text-sm">{openLinks(lat, lon).map(link => <a key={link.name} href={link.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">{t('map.open_in', 'Open in {{name}}', { name: link.name })}</a>)}</p>
  </section>;
}

export function FireDetailCard({ fire }: { fire: Fire }) {
  const { t } = useTranslation();
  const tr = (k: string, d: string, o?: Record<string, unknown>) => t(k, { defaultValue: d, ...o });
  return <div className="space-y-3">
    <h2 className="text-xl">{t('map.chip_fire', 'Fire {{name}}', { name: fireName(fire, tr) })}</h2>
    <p>{happenedWords(fire, tr)}</p>
    {nearestWords(fire, tr) && <p className="text-sm">{nearestWords(fire, tr)}</p>}
    <p className="text-xs text-ink-muted">{t('map.fire_note', 'Observed from satellite detections. It does not say where the fire will go or when.')}</p>
    <Link to={`/ops/fires/${fire.id}`} className="inline-flex min-h-11 items-center rounded-rq bg-action px-4 font-bold text-on-action">{t('map.fire_open', 'Open the fire')}</Link>
    <SceneStrip key={fire.id} lat={fire.lat} lon={fire.lon} />
  </div>;
}

export function NewsDetailCard({ item }: { item: NewsItem }) {
  const { t } = useTranslation();
  return <div className="space-y-3">
    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{t(`map.news_type.${item.type}`, NEWS_TYPE[item.type])} · {t('map.alert_level', '{{level}} alert', { level: item.level })}</p>
    <h2 className="text-xl">{item.title}</h2>
    <p className="text-sm text-ink-muted">{t('map.news_dates', 'Since {{date}}, updated {{age}}', { date: item.started, age: ageText(item.updated) })}</p>
    <p className="text-sm">{t('map.news_note', 'An outside alert, shown for context. It is not a TerraWatch incident.')}</p>
    <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">{t('map.news_source', 'Source: GDACS report')}</a>
    <SceneStrip key={item.id} lat={item.lat} lon={item.lon} />
  </div>;
}
