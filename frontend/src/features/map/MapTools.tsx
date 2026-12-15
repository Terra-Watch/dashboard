import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/ground/icons';
import { LayersPopover, type LayerSwitch } from './LayersPopover';
import type { GroundKey, ViewMode } from './style.ts';

export type MapToolsProps = {
  view: ViewMode; onView: (view: ViewMode) => void;
  /** Layer switches this screen has; none hides the Layers button. */
  layerItems: GroundKey[]; extra?: LayerSwitch[]; layers: Record<GroundKey, boolean>; onLayer: (key: GroundKey, on: boolean) => void; layersNote?: ReactNode;
  onZoom: (delta: 1 | -1) => void; onNorth: () => void;
  /** The 3D/2D switch only exists on the natural map. */
  showView?: boolean;
};

/** Concept A `.mtools` (L138-148, L375-385): the 3D/2D switch, then Layers, Zoom in, Zoom out and North up. */
export function MapTools({ view, onView, layerItems, extra = [], layers, onLayer, layersNote, onZoom, onNorth, showView = true }: MapToolsProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  const tool = (label: string, icon: Parameters<typeof Icon>[0]['name'], onClick: () => void) => <button type="button" title={label} onClick={onClick}><Icon name={icon} /><span className="vh">{label}</span></button>;
  return (
    <div className="mtools" ref={box}>
      {showView && (
        <div className="mt view2" role="group" aria-label={t('map.view_group', 'How the land is drawn')}>
          <button type="button" aria-pressed={view === '3d'} title={t('map.view_3d_title', '3D relief')} onClick={() => onView('3d')}><Icon name="view3d" />3D</button>
          <button type="button" aria-pressed={view === '2d'} title={t('map.view_2d_title', '2D sheet, north up')} onClick={() => onView('2d')}><Icon name="view2d" />2D</button>
        </div>
      )}
      <div className="mt">
        {(layerItems.length > 0 || extra.length > 0) && <button type="button" ref={button} aria-expanded={open} aria-controls="layersPop" title={t('map.layers', 'Layers')} onClick={() => setOpen(value => !value)}><Icon name="layers" /><span className="vh">{t('map.layers', 'Layers')}</span></button>}
        {tool(t('map.zoom_in', 'Zoom in'), 'zoomIn', () => onZoom(1))}
        {tool(t('map.zoom_out', 'Zoom out'), 'zoomOut', () => onZoom(-1))}
        {tool(t('map.north_up', 'North up, reset view'), 'northUp', onNorth)}
      </div>
      {(layerItems.length > 0 || extra.length > 0) && <LayersPopover id="layersPop" items={layerItems} extra={extra} layers={layers} onChange={onLayer} open={open} note={layersNote} />}
    </div>
  );
}
