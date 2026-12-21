import 'maplibre-gl/dist/maplibre-gl.css';   // loads with the map code, not with every screen

import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MapKey, type KeyRow } from './MapKey';
import { MapTools } from './MapTools';
import type { LayerSwitch } from './LayersPopover';
import { polygonsToGeoJson, pointsToGeoJson, riskCellsToGeoJson, type GroundFeatureCollection, type MapPoint, type MapPolygon, type RiskCell } from './geojson.ts';
import { currentMode, readMapColors, type MapColors, type MapMode } from './mapTokens.ts';
import { patternImages, PATTERN_IDS } from './patterns.ts';
import { buildStyle, defaultState, syncStyle, type GroundKey, type StyleSpecification, type StyleState, type ViewMode, type Screen } from './style.ts';
import { drawSymbol, SYMBOL_PIXEL_RATIO } from './symbols';
import type { SymbolKind } from './geojson.ts';

// The sheet frame (2D only) is its own chunk.
const SheetFrame = lazy(() => import('./SheetFrame'));

type MapLibreMap = InstanceType<typeof maplibregl.Map>;
type ClickEvent = { point: [number, number] | { x: number; y: number }; lngLat: { lat: number; lng: number } };
type DataSource = { setData(data: unknown): void };
let protocolReady = false;
function ensureProtocol() {
  if (protocolReady) return;
  // The worker file is given to MapLibre explicitly so the dev server and the build both serve it from this site.
  maplibregl.setWorkerUrl(workerUrl);
  maplibregl.addProtocol('pmtiles', new Protocol().tile);
  // Contour tiles are made in the browser; the code that makes them loads the first time a contour layer is drawn.
  maplibregl.addProtocol('tw-contour', async (params: { url: string }, abort: AbortController) => (await import('./contours.ts')).contourTile(params, abort));
  protocolReady = true;
}

const VIEW_KEY = 'tw_view', LAYERS_KEY = 'tw_layers';
const PHONE = '(max-width: 700px)';
const CAMERA: Record<ViewMode, { pitch: number; bearing: number }> = { '3d': { pitch: 48, bearing: -8 }, '2d': { pitch: 0, bearing: 0 } };
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SYMBOLS = ['signal', 'signal_likely', 'signal_source', 'det_likely', 'det_small', 'report', 'verified', 'responding', 'contained', 'closed', 'officer', 'task', 'me', 'news'];
const GROUND_SOURCES = ['forest', 'areas', 'words', 'bands', 'burned', 'start', 'villages', 'tracks', 'look', 'cutline'] as const;
export type GroundSourceId = (typeof GROUND_SOURCES)[number];
/** What the forecast, spread and around-me screens draw on the land; each source is a GeoJSON collection (geojson.ts builds the forecast ones). */
export type GroundData = { sources?: Partial<Record<GroundSourceId, GroundFeatureCollection>>; screen?: Screen; levelsReady?: boolean; area?: number | null; burned?: boolean };
const ALL_LAYERS: GroundKey[] = ['levels', 'names', 'water', 'roads', 'contours', 'stations', 'cut'];

function readView(fallback?: ViewMode): ViewMode {
  try { const stored = localStorage.getItem(VIEW_KEY); if (stored === '3d' || stored === '2d') return stored; } catch { /* private mode: the default applies */ }
  return fallback ?? (window.matchMedia(PHONE).matches ? '2d' : '3d');
}
function readLayers(off: GroundKey[] = []): StyleState['layers'] {
  const all = defaultState('3d').layers;
  for (const key of off) all[key] = false;   // this screen's starting choice; a saved choice below still wins
  try { const stored = JSON.parse(localStorage.getItem(LAYERS_KEY) ?? '{}'); for (const key of ALL_LAYERS) if (typeof stored[key] === 'boolean') all[key] = stored[key]; } catch { /* keep the defaults */ }
  return all;
}
const keep = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* the choice lasts this visit */ } };

const POINTS = 'tw-points', POINTS_SEL = 'tw-points-selected', POLY = 'tw-polygons', RISK = 'tw-risk';
const LINES = 'tw-lines', IMAGE = 'tw-image', TERRAIN = 'tw-terrain';
const LINE_TONES = ['road', 'water', 'draft', 'fireline'] as const;
type Quad = [[number, number], [number, number], [number, number], [number, number]];
/** A georeferenced picture drawn under the symbols (used by the what-if page for the burned area). Corner order: top-left, top-right, bottom-right, bottom-left. */
export type MapImageOverlay = { url: string; coordinates: Quad; opacity?: number };
/** A line drawn under the symbols. Tones: road, water, draft (being drawn) and fireline (a drawn fire line). */
export type MapLine = { id: string; coords: Array<[number, number]>; tone: (typeof LINE_TONES)[number] };
type MapLibreMapInstance = InstanceType<typeof maplibregl.Map>;

function lineStyle(tone: (typeof LINE_TONES)[number], c: MapColors): { color: string; width: number; dash?: number[]; casing?: string } {
  switch (tone) {
    case 'road': return { color: c.muted, width: 1.5 };
    case 'water': return { color: c.boundary, width: 2.5, dash: [1, 1.5] };
    case 'draft': return { color: c.text, width: 3, dash: [2, 2] };
    case 'fireline': return { color: c.text, width: 4, casing: c.surface };
  }
}

function installExtras(map: MapLibreMap, colors: MapColors) {
  for (const tone of LINE_TONES) for (const part of ['casing', 'line']) { const id = `${LINES}-${tone}-${part}`; if (map.getLayer(id)) map.removeLayer(id); }
  for (const id of [IMAGE, TERRAIN]) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of [LINES, IMAGE, TERRAIN]) if (map.getSource(id)) map.removeSource(id);
  map.addSource(LINES, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  for (const tone of LINE_TONES) {
    const s = lineStyle(tone, colors);
    const filter: ['==', ['get', string], string] = ['==', ['get', 'tone'], tone];
    if (s.casing) map.addLayer({ id: `${LINES}-${tone}-casing`, type: 'line', source: LINES, filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': s.casing, 'line-width': s.width + 3 } });
    map.addLayer({ id: `${LINES}-${tone}-line`, type: 'line', source: LINES, filter, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': s.color, 'line-width': s.width, ...(s.dash ? { 'line-dasharray': s.dash } : {}) } });
  }
}
const TONES = ['forest', 'wash_extreme', 'wash_high', 'wash_moderate', 'wash_weak', 'cell', 'advisory', 'warning', 'envelope', 'band', 'observed', 'fire', 'grew', 'dim', 'foot', 'footnew', 'notice'] as const;

function toneStyle(tone: (typeof TONES)[number], c: MapColors): { color: string; fill: number; dash?: number[]; width: number } {
  switch (tone) {
    case 'forest': return { color: c.ok, fill: 0.28, width: 0.6 };                   // a forest cell the model scores, with no rating drawn on it
    // the forest land of cells in a rated area: a wash with a hairline edge, so a wide area reads as a warning and the cells to patrol (tone cell) stand out
    case 'wash_extreme': return { color: c.danger, fill: 0.34, width: 0.3 };
    case 'wash_high': return { color: c.danger, fill: 0.2, width: 0.3 };
    case 'wash_moderate': return { color: c.warn, fill: 0.2, width: 0.3 };
    case 'wash_weak': return { color: c.unconfirmed, fill: 0.14, width: 0.3 };
    case 'cell': return { color: c.danger, fill: 0.22, width: 2 };
    case 'advisory': return { color: c.warn, fill: 0.16, dash: [2, 2], width: 2 };
    case 'warning': return { color: c.danger, fill: 0.14, dash: [2, 2], width: 2.5 };
    case 'envelope': return { color: c.unconfirmed, fill: 0.1, dash: [3, 2], width: 2 };
    case 'band': return { color: c.unconfirmed, fill: 0, dash: [1, 2], width: 1.5 };
    case 'observed': return { color: c.text, fill: 0, width: 2.5 };
    case 'fire': return { color: c.danger, fill: 0.7, width: 1 };                   // the fire so far: solid red
    case 'foot': return { color: c.unconfirmed, fill: 0.22, dash: [2, 1.2], width: 2 };           // a fire footprint nobody has confirmed: dashed blue (decision O1)
    case 'footnew': return { color: c.unconfirmed, fill: 0.4, dash: [2, 1.2], width: 2 };        // what the newest satellite look added
    case 'notice': return { color: c.text, fill: 0, dash: [6, 2, 1, 2], width: 1.5 };           // a published notice area: dash-dot edge, no fill
    case 'dim': return { color: c.muted, fill: 0, width: 0.8 };                      // areas you did not choose step back to a hairline
    case 'grew': return { color: c.warn, fill: 0.9, width: 1.5 };                  // what the newest pass added: amber, clearly apart from the red
  }
}

function install(map: MapLibreMap, colors: MapColors) {
  for (const id of [POINTS, POINTS_SEL]) if (map.getLayer(id)) map.removeLayer(id);
  for (const tone of TONES) for (const part of ['fill', 'line']) { const id = `${POLY}-${tone}-${part}`; if (map.getLayer(id)) map.removeLayer(id); }
  if (map.getLayer(RISK)) map.removeLayer(RISK);
  if (map.getLayer(`${RISK}-outline`)) map.removeLayer(`${RISK}-outline`);
  for (const id of [POINTS, POLY, RISK]) if (map.getSource(id)) map.removeSource(id);
  map.addSource(POLY, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource(POINTS, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource(RISK, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  
  // Add polygon layers first (bottom)
  for (const tone of TONES) {
    const s = toneStyle(tone, colors);
    const filter: ['==', ['get', string], string] = ['==', ['get', 'tone'], tone];
    if (s.fill > 0) map.addLayer({ id: `${POLY}-${tone}-fill`, type: 'fill', source: POLY, filter, paint: { 'fill-color': s.color, 'fill-opacity': s.fill } });
    map.addLayer({ id: `${POLY}-${tone}-line`, type: 'line', source: POLY, filter, paint: { 'line-color': s.color, 'line-width': s.width, ...(s.dash ? { 'line-dasharray': s.dash } : {}) } });
  }
  
  // Risk layer: graduated circles with two-tone outline (dark outer, white inner)
  // Outer dark ring layer (bottom)
  map.addLayer({
    id: `${RISK}-outline`,
    type: 'circle',
    source: RISK,
    paint: {
      'circle-radius': [
        'interpolate', ['linear'], ['zoom'],
        5, 5,    // At zoom 5, outer ring is 5px
        9, 9,    // At zoom 9, outer ring is 9px  
        11, 13   // At zoom 11, outer ring is 13px
      ],
      'circle-color': colors.text,  // Dark outline using text token
      'circle-opacity': 0.85,
    },
  });
  
  // Main risk circle layer with white inner stroke (on top of outline)
  map.addLayer({
    id: RISK,
    type: 'circle',
    source: RISK,
    paint: {
      'circle-radius': [
        'interpolate', ['linear'], ['zoom'],
        5, 4,    // At zoom 5, circles are 4px
        9, 8,    // At zoom 9, circles are 8px
        11, 12   // At zoom 11, circles are 12px
      ],
      'circle-color': [
        'match', ['get', 'band'],
        'Very high', colors.outlook5,
        'High', colors.outlook4,
        'Moderate', colors.outlook3,
        'Low', colors.outlook2,
        colors.outlook1  // Fallback
      ],
      'circle-opacity': 0.7,
      'circle-stroke-width': 2,
      'circle-stroke-color': colors.surface,  // White/light inner stroke
    },
  });
  
  installExtras(map, colors);

  // Point symbols and selection on top
  map.addLayer({ id: POINTS_SEL, type: 'circle', source: POINTS, filter: ['==', ['get', 'id'], '__none__'], paint: { 'circle-radius': 19, 'circle-color': colors.surface, 'circle-opacity': 0.0, 'circle-stroke-color': colors.action, 'circle-stroke-width': 3 } });
  map.addLayer({
    id: POINTS, type: 'symbol', source: POINTS,
    layout: { 'icon-image': ['get', 'symbol'], 'icon-allow-overlap': true, 'icon-size': 0.8, 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Medium'], 'text-size': 12, 'text-offset': [0, 1.7], 'text-anchor': 'top', 'text-optional': true },
    paint: { 'icon-opacity': ['get', 'opacity'], 'text-color': colors.text, 'text-halo-color': colors.halo, 'text-halo-width': 1.6 },
  });
}


export type MapViewProps = {
  label: string;
  points?: MapPoint[]; polygons?: MapPolygon[]; riskCells?: RiskCell[];
  selectedId?: string | null; onSelect?: (id: string | null) => void;
  onMapClick?: (lat: number, lon: number) => void;
  bounds?: [[number, number], [number, number]] | null;
  /** Refit only when this key changes; omitted callers keep the existing bounds-change behavior. */
  fitBoundsKey?: string;
  center?: [number, number]; zoom?: number;
  className?: string; children?: ReactNode;
  /** Additive, for the what-if page. */
  imageOverlay?: MapImageOverlay | null; lines?: MapLine[];
  onMapReady?: (map: MapLibreMapInstance) => void;
  onMapDoubleClick?: (lat: number, lon: number) => void;
  doubleClickZoom?: boolean;
  /** A picture drawn under the basemap labels (hillshade and land-cover tint). */
  terrainOverlay?: MapImageOverlay | null;
  /** Below this zoom the minor point symbols (satellite signals, outside alerts) are not drawn, so a country view stays readable. */
  detailFromZoom?: number;
  /** How the land is drawn when the person has not chosen yet: desk 3D, phone 2D. */
  defaultView?: ViewMode;
  /** The switches in the Layers popover; an empty list hides the button. */
  layerItems?: GroundKey[];
  /** Layers this screen starts without, until the person switches them on. */
  layersOff?: GroundKey[];
  /** Switches that belong to the screen, listed first in the Layers popover (the Ops Map's events). */
  extraLayers?: LayerSwitch[];
  /** Small print at the foot of the Layers popover. */
  layersNote?: ReactNode;
  ground?: GroundData;
  /** The open area's cell box, for the 11 km grid on the 2D sheet. */
  sheetGrid?: [number, number, number, number] | null;
  mapKey?: { title: string; rows: KeyRow[]; note?: string; defaultOpen?: boolean } | null;
  /** The person chose an area on the map (forecast screens). Fires only while the levels are drawn. */
  onAreaPick?: (id: number) => void;
  /** HTML marks on the land (flags, grid references, section ends); the screen builds the elements with marks.ts. */
  markers?: MapMarker[];
  /** Pitch and bearing of the 3D camera when `bounds` is fitted (an area opens tilted and turned, L1014). */
  fitCamera?: { pitch: number; bearing: number };
  /** A banner is showing over the map: the tools and the 2D frame move down. */
  bannerOn?: boolean;
  /** A screen can make the map draw as one view for a moment (the print sheet needs the 2D sheet); the person's own choice is not stored by it. */
  forcedView?: ViewMode | null;
  /** Told the view the land is drawn in (the screen picks flags in 3D and grid references in 2D). */
  onViewChange?: (view: ViewMode) => void;
};
export type MapMarker = { id: string; lon: number; lat: number; element: HTMLElement; anchor?: 'bottom-left' | 'bottom' | 'center'; /** Lies on the map and turns and tilts with it (the bearing ring). */ flat?: boolean };

/** The one map. MapLibre GL, self-hosted PMTiles basemap and elevation, fonts from this site (no third-party requests). */
export function MapView({ label, points = [], polygons = [], riskCells = [], selectedId = null, onSelect, onMapClick, bounds, fitBoundsKey, center = [84.5, 21], zoom = 6, className = 'h-[60vh] min-h-80', children, imageOverlay = null, lines, onMapReady, onMapDoubleClick, doubleClickZoom = true, terrainOverlay = null,  detailFromZoom, defaultView, layerItems = ['water', 'roads', 'contours'], layersOff, extraLayers, layersNote, ground, sheetGrid = null, mapKey = null, onAreaPick, markers, fitCamera, bannerOn = false, forcedView = null, onViewChange }: MapViewProps) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const colorsRef = useRef<MapColors | null>(null);
  const handlers = useRef({ onSelect, onMapClick, onMapDoubleClick, onMapReady, onAreaPick });
  handlers.current = { onSelect, onMapClick, onMapDoubleClick, onMapReady, onAreaPick };
  const [ready, setReady] = useState(false);
  /** Counts overlay rebuilds; every effect that fills the map depends on it so data is put back after a restyle. */
  const [epoch, setEpoch] = useState(0);
  const [view, setViewState] = useState<ViewMode>(() => readView(defaultView));
  const [layers, setLayers] = useState(() => readLayers(layersOff));
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const natural = true;   // shortcut: the natural map is the only map now; the flag stays so the many `natural &&` guards below need no rewrite
  const naturalRef = useRef(natural); naturalRef.current = natural;
  // The style state of the natural map; read by the long-lived handlers through a ref.
  const styleState: StyleState = { view, layers, screen: ground?.screen ?? 'ops', levelsReady: ground?.levelsReady ?? false, area: ground?.area ?? null, burned: ground?.burned ?? false };
  const stateRef = useRef(styleState); stateRef.current = styleState;
  const lastFitBoundsKey = useRef<string | undefined>(undefined);
  const fitCameraRef = useRef(fitCamera); fitCameraRef.current = fitCamera;
  const [failed, setFailed] = useState(false);
  const pointData = useMemo(() => pointsToGeoJson(points), [points]);
  const polygonData = useMemo(() => polygonsToGeoJson(polygons), [polygons]);
  const riskData = useMemo(() => riskCellsToGeoJson(riskCells), [riskCells]);
  const phone = typeof window !== 'undefined' && window.matchMedia(PHONE).matches;

  const patternsFor = useRef<Partial<Record<MapMode, ReturnType<typeof patternImages>>>>({});
  const patternImage = (mode: MapMode, id: string) => ((patternsFor.current[mode] ??= patternImages(mode)))[id];

  useEffect(() => {
    if (!host.current) return;
    ensureProtocol();
    let colors: MapColors = readMapColors(); colorsRef.current = colors;
    let map: MapLibreMap;
    try {
      const initialStyle = buildStyle(currentMode(), stateRef.current);
      const camera = naturalRef.current ? CAMERA[stateRef.current.view] : { pitch: 0, bearing: 0 };
      map = new maplibregl.Map({ container: host.current, style: initialStyle as StyleSpecification, center, zoom, ...camera, maxPitch: 78, attributionControl: { compact: true }, cancelPendingTileRequestsWhileZooming: true, fadeDuration: reducedMotion() ? 0 : 150, canvasContextAttributes: { preserveDrawingBuffer: true } });
    } catch { setFailed(true); return; }
    mapRef.current = map; setMap(map);
    // shortcut: the map is reachable from the browser console and the tests only while developing; the production build exposes nothing.
    if (import.meta.env.DEV) (window as unknown as { __twMap?: MapLibreMap }).__twMap = map;
    (map as unknown as { setMissingStyleImageResolver(resolver: (id: string) => void): void }).setMissingStyleImageResolver(id => {
      if (map.hasImage(id)) return;
      if ((PATTERN_IDS as readonly string[]).includes(id)) map.addImage(id, patternImage(currentMode(), id), { pixelRatio: 1 });
      else map.addImage(id, drawSymbol(id as SymbolKind, colorsRef.current ?? colors), { pixelRatio: SYMBOL_PIXEL_RATIO });
    });

    let setupCompleted = false;
    const setup = () => { if (setupCompleted) return; setupCompleted = true; install(map, colors); setReady(true); };
    map.once('load', setup);
    map.once('style.load', setup);
    // One tile that fails to download is a slow moment, not a dead map: retry the source a few times, and show the banner only while nothing has drawn.
    let osmTiles = 0, osmRetries = 0;
    map.on('sourcedata', (event: { sourceId?: string; tile?: unknown }) => { if (event.sourceId === 'osm' && event.tile) { osmTiles++; setFailed(false); } });
    map.on('error', (event: { error?: { message?: string }; sourceId?: string }) => {
      const osm = event.sourceId === 'osm';
      if (osm && osmRetries < 3) { osmRetries++; window.setTimeout(() => { try { (map.getSource('osm') as { reload?: () => void } | undefined)?.reload?.(); } catch { /* the map was removed */ } }, 1500 * osmRetries); }
      if ((osm && osmTiles === 0) || (!naturalRef.current && /pmtiles|resq-basemap|Failed to fetch/i.test(String(event.error?.message)))) setFailed(true);
    });
    map.on('click', (event: ClickEvent & { originalEvent?: { target?: unknown } }) => {
      if ((event.originalEvent?.target as Element | undefined)?.closest?.('[data-map-chip]')) return;  // a title chip has its own click
      if (stateRef.current.screen === 'forecast' && stateRef.current.levelsReady && map.getLayer('area-hit')) {
        const area = map.queryRenderedFeatures(event.point, { layers: ['area-hit'] })[0];
        if (area && typeof area.id === 'number') { handlers.current.onAreaPick?.(area.id); return; }
      }
      const hit = map.getLayer(POINTS) ? map.queryRenderedFeatures(event.point, { layers: [POINTS] })[0] : undefined;
      if (hit) handlers.current.onSelect?.(String(hit.properties?.id)); else { handlers.current.onSelect?.(null); handlers.current.onMapClick?.(event.lngLat.lat, event.lngLat.lng); }
    });
    map.on('dblclick', (event: ClickEvent) => { handlers.current.onMapDoubleClick?.(event.lngLat.lat, event.lngLat.lng); });
    let hovered: number | null = null;
    const hover = (id: number | null) => {
      if (id === hovered) return;
      if (hovered !== null) map.setFeatureState({ source: 'areas', id: hovered }, { hover: false });
      hovered = id; if (id !== null) map.setFeatureState({ source: 'areas', id }, { hover: true });
    };
    map.on('mousemove', (event: ClickEvent) => {
      const on = stateRef.current.screen === 'forecast' && stateRef.current.levelsReady && !!map.getLayer('area-hit');
      const area = on ? map.queryRenderedFeatures(event.point, { layers: ['area-hit'] })[0] : undefined;
      hover(typeof area?.id === 'number' ? area.id : null);
      if (area) { map.getCanvas().style.cursor = 'pointer'; return; }
      if (map.getLayer(POINTS)) map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers: [POINTS] }).length ? 'pointer' : handlers.current.onMapClick ? 'crosshair' : ''; });
    // A change of mode (Day, Night, Sunlight) repaints the base and puts the overlays back in the new colours.
    const restyle = () => {
      colors = readMapColors(); colorsRef.current = colors;
      for (const kind of SYMBOLS) if (map.hasImage(kind)) map.removeImage(kind);
      const mode = currentMode();
      for (const id of PATTERN_IDS) if (map.hasImage(id)) map.updateImage(id, patternImage(mode, id));
      syncStyle(map, mode, stateRef.current);
      install(map, colors); setEpoch(n => n + 1);
    };
    window.addEventListener('tw-theme', restyle);
    const mq = window.matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', restyle);
    return () => { window.removeEventListener('tw-theme', restyle); mq.removeEventListener('change', restyle); map.remove(); mapRef.current = null; setMap(null); };
    // The map is created once; data and view changes are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The view, the layer switches and the screen's state go through the one style builder.
  useEffect(() => { const m = mapRef.current; if (ready && m && natural) syncStyle(m, currentMode(), stateRef.current); }, [ready, natural, epoch, view, layers, styleState.screen, styleState.levelsReady, styleState.area, styleState.burned]);
  const chosenView = useRef<ViewMode | null>(null);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m || !natural) return;
    if (chosenView.current === null) { chosenView.current = view; return; }   // the first draw already has this view's camera
    if (chosenView.current === view) return;
    chosenView.current = view;
    if (view === '3d') { m.dragRotate.enable(); m.touchPitch.enable(); } else m.touchPitch.disable();
    m.easeTo({ ...CAMERA[view], duration: reducedMotion() ? 0 : 900 });
  }, [ready, natural, view]);
  useEffect(() => { const m = mapRef.current; if (ready && m && natural && view === '2d') m.touchPitch.disable(); }, [ready, natural, view]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    for (const id of GROUND_SOURCES) (m.getSource(id) as unknown as DataSource | undefined)?.setData(ground?.sources?.[id] ?? { type: 'FeatureCollection', features: [] });
  }, [ready, natural, ground?.sources]);

  useEffect(() => { if (forcedView) setViewState(forcedView); }, [forcedView]);
  useEffect(() => { onViewChange?.(natural ? view : '3d'); }, [view, natural]);   // eslint-disable-line react-hooks/exhaustive-deps
  const setView = useCallback((next: ViewMode) => { setViewState(next); keep(VIEW_KEY, next); }, []);
  const setLayer = useCallback((key: GroundKey, on: boolean) => setLayers(prev => { const next = { ...prev, [key]: on }; keep(LAYERS_KEY, JSON.stringify(next)); return next; }), []);

  useEffect(() => {
    const m = mapRef.current as unknown as { getLayer(id: string): unknown; setFilter(id: string, filter: unknown): void } | null;
    if (!ready || detailFromZoom === undefined || !m?.getLayer(POINTS)) return;
    m.setFilter(POINTS, ['step', ['zoom'], ['!', ['in', ['get', 'symbol'], ['literal', ['signal', 'news']]]], detailFromZoom, true]);
  }, [ready, epoch, detailFromZoom]);

  // The chosen area carries feature-state `sel` (the heavy frame); the others step back through the paint expressions (style.ts `focus`).
  const selectedArea = useRef<number | null>(null);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m || !m.getSource('areas')) return;
    const next = ground?.area ?? null;
    if (selectedArea.current !== null && selectedArea.current !== next) m.setFeatureState({ source: 'areas', id: selectedArea.current }, { sel: false });
    if (next !== null) m.setFeatureState({ source: 'areas', id: next }, { sel: true });
    selectedArea.current = next;
  }, [ready, epoch, ground?.area, ground?.sources]);
  useEffect(() => {
    const m = mapRef.current; if (!m || !markers?.length) return;
    const made = markers.map(k => new maplibregl.Marker({ element: k.element, anchor: k.anchor ?? 'center', ...(k.flat ? { pitchAlignment: 'map', rotationAlignment: 'map' } : {}) }).setLngLat([k.lon, k.lat]).addTo(m));
    return () => made.forEach(k => k.remove());
  }, [map, markers]);
  useEffect(() => { const m = mapRef.current; if (ready && m) (m.getSource(POINTS) as unknown as DataSource | undefined)?.setData(pointData); }, [ready, epoch, pointData]);
  useEffect(() => { const m = mapRef.current; if (ready && m) (m.getSource(POLY) as unknown as DataSource | undefined)?.setData(polygonData); }, [ready, epoch, polygonData]);
  useEffect(() => { const m = mapRef.current; if (ready && m) (m.getSource(RISK) as unknown as DataSource | undefined)?.setData(riskData); }, [ready, epoch, riskData]);
  const lineData = useMemo(() => ({ type: 'FeatureCollection', features: (lines ?? []).filter(l => l.coords.length >= 2).map(l => ({ type: 'Feature', id: l.id, properties: { id: l.id, tone: l.tone }, geometry: { type: 'LineString', coordinates: l.coords } })) }), [lines]);
  useEffect(() => { const m = mapRef.current; if (ready && m) (m.getSource(LINES) as unknown as DataSource | undefined)?.setData(lineData); }, [ready, epoch, lineData]);
  useEffect(() => { const m = mapRef.current; if (ready && m) handlers.current.onMapReady?.(m); }, [ready, epoch]);
  useEffect(() => { const m = mapRef.current; if (!m) return; if (doubleClickZoom) m.doubleClickZoom.enable(); else m.doubleClickZoom.disable(); }, [ready, epoch, doubleClickZoom]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    const existing = m.getSource(TERRAIN) as unknown as { updateImage(o: { url: string; coordinates: Quad }): void } | undefined;
    if (!terrainOverlay) { if (m.getLayer(TERRAIN)) m.removeLayer(TERRAIN); if (existing) m.removeSource(TERRAIN); return; }
    if (existing) { existing.updateImage({ url: terrainOverlay.url, coordinates: terrainOverlay.coordinates }); return; }
    // Under the basemap labels, so place names stay crisp on top of the shading.
    const firstLabel = m.getStyle().layers.find((l: { type: string }) => l.type === 'symbol')?.id;
    m.addSource(TERRAIN, { type: 'image', url: terrainOverlay.url, coordinates: terrainOverlay.coordinates });
    m.addLayer({ id: TERRAIN, type: 'raster', source: TERRAIN, paint: { 'raster-opacity': terrainOverlay.opacity ?? 1, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, firstLabel ?? (m.getLayer(`${POLY}-cell-fill`) ? `${POLY}-cell-fill` : undefined));
  }, [ready, epoch, terrainOverlay]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m) return;
    const existing = m.getSource(IMAGE) as unknown as { updateImage(o: { url: string; coordinates: Quad }): void } | undefined;
    if (!imageOverlay) { if (m.getLayer(IMAGE)) m.removeLayer(IMAGE); if (existing) m.removeSource(IMAGE); return; }
    if (existing) { existing.updateImage({ url: imageOverlay.url, coordinates: imageOverlay.coordinates }); return; }
    m.addSource(IMAGE, { type: 'image', url: imageOverlay.url, coordinates: imageOverlay.coordinates });
    m.addLayer({ id: IMAGE, type: 'raster', source: IMAGE, paint: { 'raster-opacity': imageOverlay.opacity ?? 1, 'raster-fade-duration': 0 } }, m.getLayer(`${POLY}-cell-fill`) ? `${POLY}-cell-fill` : undefined);
  }, [ready, epoch, imageOverlay]);
  useEffect(() => { const m = mapRef.current; if (ready && m?.getLayer(POINTS_SEL)) m.setFilter(POINTS_SEL, ['==', ['get', 'id'], selectedId ?? '__none__']); }, [ready, epoch, selectedId]);
  useEffect(() => {
    const m = mapRef.current; if (!ready || !m || !bounds) return;
    if (fitBoundsKey !== undefined) {
      if (lastFitBoundsKey.current === fitBoundsKey) return;
      lastFitBoundsKey.current = fitBoundsKey;
    }
    m.fitBounds(bounds, { padding: 48, maxZoom: 13, ...(natural ? (stateRef.current.view === '3d' && fitCameraRef.current ? fitCameraRef.current : CAMERA[stateRef.current.view]) : {}), animate: !reducedMotion() });
  }, [ready, bounds, fitBoundsKey]);

  return (
    <div className={`relative overflow-hidden border border-line ${view === '2d' && natural ? 'v2d' : ''}${bannerOn ? ' on-banner' : ''} ${className}`} style={{ background: 'var(--m-paper)' }}>
      <div ref={host} role="region" aria-label={label} aria-describedby="map-help" tabIndex={0} style={{ position: 'absolute', inset: 0 }} data-testid="map" data-ready={ready} data-view={natural ? view : 'legacy'} data-points={pointData.features.length} data-risk-cells={riskCells.length} data-polygons={polygonData.features.length} />
      <p id="map-help" className="sr-only">{t('map.help', 'Arrow keys move the map. Plus and minus zoom. The same information is listed beside the map.')}</p>
      {natural && view === '2d' && map && <Suspense fallback={null}><SheetFrame map={map} gridBox={sheetGrid} phone={phone} top={bannerOn ? 46 : 0} /></Suspense>}
      <MapTools view={view} onView={setView} showView={natural} layerItems={natural ? layerItems : []} extra={extraLayers} layersNote={layersNote} layers={layers} onLayer={setLayer}
        onZoom={delta => (delta > 0 ? mapRef.current?.zoomIn() : mapRef.current?.zoomOut())}
        onNorth={() => mapRef.current?.easeTo({ bearing: 0, pitch: natural && view === '3d' ? 45 : 0, duration: reducedMotion() ? 0 : 500 })} />
      {mapKey && <MapKey title={mapKey.title} rows={mapKey.rows} note={mapKey.note} defaultOpen={mapKey.defaultOpen ?? !phone} />}
      {failed && <div role="alert" className="absolute inset-x-3 top-3 rounded-rq border border-ink bg-raise p-3 text-sm text-ink">{t('map.failed', 'The map background could not be loaded. The list beside the map still works.')}</div>}
      {children}
    </div>
  );
}
