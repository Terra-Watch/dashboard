// "Satellite pictures" of a place (MAP_PLAN.md 7, decision O4): the days a satellite passed, as rows; the picture is fetched from NASA GIBS by the browser only after "Show picture" is pressed,
// because showing it sends this place to NASA. A picture does not confirm a fire.
import { useQuery } from '@tanstack/react-query';
import { useState, useSyncExternalStore } from 'react';
import { api } from '../../app/http';
import { Block, Btn, Lim } from '../../ui/ground/Reading';
import { useTt } from '../forecast/tt';
import { openLinks, sceneImage } from './eventFeed';

const subscribe = (cb: () => void) => { window.addEventListener('online', cb); window.addEventListener('offline', cb); return () => { window.removeEventListener('online', cb); window.removeEventListener('offline', cb); }; };
const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

export function ScenePasses({ lat, lon }: { lat: number; lon: number }) {
  const tt = useTt(); const online = useOnline();
  const scenes = useQuery({ queryKey: ['scenes', lat.toFixed(3), lon.toFixed(3)], retry: false, staleTime: 60 * 60_000, enabled: online, queryFn: () => api<{ items: Array<{ date: string; cloud: number }> }>(`/api/ops/events/scenes?lat=${lat}&lon=${lon}`) });
  const [chosen, setChosen] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);   // the day whose picture was asked for
  const [broken, setBroken] = useState<string | null>(null);
  const items = scenes.data?.items ?? [];
  const day = items.find(x => x.date === chosen) ?? items.find(x => x.cloud <= 30) ?? items[0];
  return (
    <Block label={tt('map.scenes', 'Satellite pictures')}>
      {!online && <p className="lim">{tt('map.pictures_offline', 'Pictures need a connection.')}</p>}
      {online && scenes.isLoading && <p role="status" className="lim">{tt('map.scenes_loading', 'Looking for satellite passes')}</p>}
      {online && scenes.isError && <p role="status" className="lim">{tt('map.scenes_off', 'Satellite pictures are not available right now.')}</p>}
      {scenes.data && !items.length && <p className="lim">{tt('map.scenes_none', 'No satellite pass in the last 90 days.')}</p>}
      {day && (
        <>
          <div className="passes" role="group" aria-label={tt('map.scene_dates', 'Satellite pass dates')}>
            {items.map(x => <button key={x.date} type="button" aria-pressed={x.date === day.date} onClick={() => setChosen(x.date)}>{x.date.slice(5)}<small>{tt('map.cloud_pct', '{{n}}% cloud', { n: x.cloud })}</small></button>)}
          </div>
          {shown === day.date ? (broken === day.date ? <p role="status" className="lim" style={{ marginTop: 8 }}>{tt('map.scene_missing', 'No picture for this day yet.')}</p>
            : <img className="scenepic" src={sceneImage(lat, lon, day.date)} onError={() => setBroken(day.date)} alt={tt('map.scene_alt', 'Satellite picture around the place on {{date}}', { date: day.date })} />)
            : <div className="acts" style={{ marginTop: 8 }}><Btn onClick={() => setShown(day.date)}>{tt('map.show_picture', 'Show picture')}</Btn></div>}
          <Lim>{tt('map.scene_privacy', 'Showing a picture sends this place to NASA GIBS. A picture does not confirm a fire.')}</Lim>
        </>)}
      <p className="lim" style={{ marginTop: 8 }}>{openLinks(lat, lon).map((l, i) => <span key={l.name}>{i > 0 && ' · '}<a className="underline" href={l.url} target="_blank" rel="noopener noreferrer">{tt('map.open_in', 'Open in {{name}}', { name: l.name })}</a></span>)}</p>
    </Block>
  );
}
