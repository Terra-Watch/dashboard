import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { GroundKey } from './style.ts';

/** Layer names and their small print, as concept A L718. */
const DEFS: Record<GroundKey, [label: string, hint?: string]> = {
  levels: ['Forecast levels', 'forest land, by area'], names: ['Level words', 'on the land'], water: ['Rivers and lakes'], roads: ['Roads and tracks'],
  contours: ['Contours', '2D sheet, and near a fire in 3D'], stations: ['Stations', 'illustrative, none deployed'], cut: ['Ground section line'],
};

export type LayerSwitch = { id: string; label: string; hint?: string; on: boolean; onChange: (on: boolean) => void };

/** `.pop#layersPop`: one checkbox per layer this screen has. The caller owns open and close (Escape and outside click). */
export function LayersPopover({ id, items, layers, onChange, open, note, extra = [] }: { id: string; items: GroundKey[]; layers: Record<GroundKey, boolean>; onChange: (key: GroundKey, on: boolean) => void; open: boolean; note?: ReactNode; extra?: LayerSwitch[] }) {
  const { t } = useTranslation();
  return (
    <div className={`pop${open ? ' open' : ''}`} id={id} role="dialog" aria-label={t('map.layers', 'Layers')}>
      <h4>{t('map.layers', 'Layers')}</h4>
      {extra.map(x => (
        <label key={x.id} className="it">
          <input type="checkbox" checked={x.on} onChange={event => x.onChange(event.target.checked)} />
          <span>{x.label}{x.hint && <small>{x.hint}</small>}</span>
        </label>
      ))}
      {items.map(key => (
        <label key={key} className="it">
          <input type="checkbox" checked={layers[key]} onChange={event => onChange(key, event.target.checked)} />
          <span>{t(`map.layer.${key}`, DEFS[key][0])}{DEFS[key][1] && <small>{t(`map.layer.${key}_hint`, DEFS[key][1]!)}</small>}</span>
        </label>
      ))}
      {note && <p>{note}</p>}
    </div>
  );
}
