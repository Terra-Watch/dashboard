import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isDark, readMapColors, type MapColors } from './colors';
import { polygonsToGeoJson, pointsToGeoJson, riskCellsToGeoJson, type MapPoint, type MapPolygon, type RiskCell } from './geojson';
import { basemapStyle, type StyleSpecification } from './style';
import { drawSymbol, SYMBOL_PIXEL_RATIO } from './symbols';
import type { SymbolKind } from './geojson';

type MapLibreMap = InstanceType<typeof maplibregl.Map>;
type ClickEvent = { point: [number, number] | { x: number; y: number }; lngLat: { lat: number; lng: number } };
type DataSource = { setData(data: unknown): void };
let protocolReady = false;
function ensureProtocol() {
  if (protocolReady) return;
  // The worker file is given to MapLibre explicitly so the dev server and the build both serve it from this site.
  maplibregl.setWorkerUrl(workerUrl);
  maplibregl.addProtocol('pmtiles', new Protocol().tile);
  protocolReady = true;
}

const POINTS = 'tw-points', POINTS_SEL = 'tw-points-selected', POLY = 'tw-polygons', RISK = 'tw-risk';
const LINES = 'tw-lines', IMAGE = 'tw-image', TERRAIN = 'tw-terrain', TILED_IMAGE = 'tw-tiled-image', DEM = 'tw-dem';
const LINE_TONES = ['road', 'water', 'draft', 'fireline'] as const;
type Quad = [[number, number], [number, number], [number, number], [number, number]];
/** A georeferenced picture drawn under the symbols (used by the what-if page for the burned area). Corner order: top-left, top-right, bottom-right, bottom-left. */
export type MapImageOverlay = { url: string; coordinates: Quad; opacity?: number };
export type MapTileOverlay = { url: string; attribution: string; opacity?: number };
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
const TONES = ['forest', 'wash_extreme', 'wash_high', 'wash_moderate', 'wash_weak', 'cell', 'advisory', 'warning', 'envelope', 'band', 'observed', 'fire', 'grew'] as const;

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
    case 'grew': return { color: c.warn, fill: 0.9, width: 1.5 };                  // what the newest pass added: amber, clearly apart from the red
  }
}

function install(map: MapLibreMap, colors: MapColors) {
  console.log('[DEBUG install] Installing sources and layers');
  for (const id of [POINTS, POINTS_SEL]) if (map.getLayer(id)) map.removeLayer(id);
  for (const tone of TONES) for (const part of ['fill', 'line']) { const id = `${POLY}-${tone}-${part}`; if (map.getLayer(id)) map.removeLayer(id); }
  if (map.getLayer(RISK)) map.removeLayer(RISK);
  if (map.getLayer(`${RISK}-outline`)) map.removeLayer(`${RISK}-outline`);
  for (const id of [POINTS, POLY, RISK]) if (map.getSource(id)) map.removeSource(id);
  
  console.log('[DEBUG install] Adding sources');
  map.addSource(POLY, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource(POINTS, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource(RISK, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  console.log('[DEBUG install] Sources added:', map.getSource(RISK) ? 'SUCCESS' : 'FAILED');
  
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
  basemapStyle?: object | null;
  /** Additive, for the what-if page. */
  imageOverlay?: MapImageOverlay | null; lines?: MapLine[];
  onMapReady?: (map: MapLibreMapInstance) => void;
  onMapDoubleClick?: (lat: number, lon: number) => void;
  doubleClickZoom?: boolean;
  /** A picture drawn under the basemap labels (hillshade and land-cover tint). */
  terrainOverlay?: MapImageOverlay | null;
  /** Dated imagery tiles, kept below operational overlays and symbols. */
  tileOverlay?: MapTileOverlay | null;
  /** Draw real terrain and pitch the camera for an oblique view. */
  terrain3D?: boolean;
  /** Replaces some map colours (labels, symbols, lines) for a dark view whatever the page theme is. */
  colorsOverride?: Partial<MapColors>;
  onTileOverlayError?: () => void;
  /** Below this zoom the minor point symbols (satellite signals, outside alerts) are not drawn, so a country view stays readable. */
  detailFromZoom?: number;
};

/** The one map. MapLibre GL, self-hosted PMTiles basemap, fonts and icons from this site (no third-party requests). */
export function MapView({ label, points = [], polygons = [], riskCells = [], selectedId = null, onSelect, onMapClick, bounds, fitBoundsKey, center = [84.5, 21], zoom = 6, className = 'h-[60vh] min-h-80', children, basemapStyle: externalBasemapStyle, imageOverlay = null, lines, onMapReady, onMapDoubleClick, doubleClickZoom = true, terrainOverlay = null, tileOverlay = null, terrain3D, colorsOverride, onTileOverlayError, detailFromZoom }: MapViewProps) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const colorsRef = useRef<MapColors | null>(null);
  const handlers = useRef({ onSelect, onMapClick, onMapDoubleClick, onMapReady, onTileOverlayError });
  handlers.current = { onSelect, onMapClick, onMapDoubleClick, onMapReady, onTileOverlayError };
  const [ready, setReady] = useState(false);
  /** Counts style rebuilds; every effect that fills the map depends on it so data is put back after a restyle. */
  const [epoch, setEpoch] = useState(0);
  const overrideRef = useRef(colorsOverride); overrideRef.current = colorsOverride;
  const externalRef = useRef(externalBasemapStyle); externalRef.current = externalBasemapStyle;
  const applied = useRef({ style: externalBasemapStyle, override: colorsOverride });
  const lastFitBoundsKey = useRef<string | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const pointData = useMemo(() => pointsToGeoJson(points), [points]);
  const polygonData = useMemo(() => polygonsToGeoJson(polygons), [polygons]);
  const riskData = useMemo(() => {
    const data = riskCellsToGeoJson(riskCells);
    console.log('[DEBUG MapView] Risk GeoJSON created:', data.features.length, 'features');
    return data;
  }, [riskCells]);

  useEffect(() => {
    if (!host.current) return;
    ensureProtocol();
    let colors: MapColors = { ...readMapColors(), ...overrideRef.current }; colorsRef.current = colors;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let map: MapLibreMap;
    try {
      const initialStyle = externalBasemapStyle ?? basemapStyle(colors, isDark());
      map = new maplibregl.Map({ container: host.current, style: initialStyle as StyleSpecification, center, zoom, attributionControl: { compact: true }, cancelPendingTileRequestsWhileZooming: true, fadeDuration: reduceMotion ? 0 : 150, canvasContextAttributes: { preserveDrawingBuffer: true } });
    } catch { setFailed(true); return; }
    mapRef.current = map;
    
    // DEBUG: Expose map globally for console debugging
    if (typeof window !== 'undefined') {
      (window as any).__twMap = map;
      console.log('Map instance exposed as window.__twMap');
    }
    
    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    (map as unknown as { setMissingStyleImageResolver(resolver: (id: string) => void): void }).setMissingStyleImageResolver(id => { if (!map.hasImage(id)) map.addImage(id, drawSymbol(id as SymbolKind, colorsRef.current ?? colors), { pixelRatio: SYMBOL_PIXEL_RATIO }); });
    
    // Install sources and layers - use 'style.load' which is more reliable than 'load'
    const setupMap = () => {
      console.log('[DEBUG install] Map setup triggered');
      install(map, colors); 
      console.log('[DEBUG install] Install complete, setting ready to true');
      setReady(true); 
      console.log('[DEBUG install] Map load complete, ready set to true');
    };
    
    // Try both events - whichever fires first
    let setupCompleted = false;
    const safeSetup = () => {
      if (setupCompleted) return;
      setupCompleted = true;
      setupMap();
    };
    map.once('load', safeSetup);
    map.once('style.load', safeSetup);
    
    // Fallback: if neither fires within 1 second, do it anyway
    setTimeout(() => {
      if (!setupCompleted && map.isStyleLoaded()) {
        console.log('[DEBUG install] Fallback setup triggered');
        safeSetup();
      }
    }, 1000);
    map.on('error', (event: { error?: { message?: string }; sourceId?: string }) => { if (/pmtiles|resq-basemap|Failed to fetch/i.test(String(event.error?.message))) setFailed(true); if (event.sourceId === TILED_IMAGE) handlers.current.onTileOverlayError?.(); });
    map.on('click', (event: ClickEvent & { originalEvent?: { target?: unknown } }) => {
      if ((event.originalEvent?.target as Element | undefined)?.closest?.('[data-map-chip]')) return;  // a title chip has its own click
      const hit = map.getLayer(POINTS) ? map.queryRenderedFeatures(event.point, { layers: [POINTS] })[0] : undefined;
      if (hit) handlers.current.onSelect?.(String(hit.properties?.id)); else { handlers.current.onSelect?.(null); handlers.current.onMapClick?.(event.lngLat.lat, event.lngLat.lng); }
    });
    map.on('dblclick', (event: ClickEvent) => { handlers.current.onMapDoubleClick?.(event.lngLat.lat, event.lngLat.lng); });
    map.on('mousemove', (event: ClickEvent) => { if (map.getLayer(POINTS)) map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers: [POINTS] }).length ? 'pointer' : handlers.current.onMapClick ? 'crosshair' : ''; });
    const restyle = () => { colors = { ...readMapColors(), ...overrideRef.current }; colorsRef.current = colors; for (const kind of ['signal', 'signal_likely', 'signal_source', 'report', 'verified', 'responding', 'contained', 'closed', 'officer', 'task', 'me', 'news']) if (map.hasImage(kind)) map.removeImage(kind); map.once('style.load', () => { install(map, colors); setReady(false); setReady(true); setEpoch(n => n + 1); }); map.setStyle((externalRef.current ?? basemapStyle(colors, isDark())) as StyleSpecification); };
    window.addEventListener('tw-theme', restyle);
    const mq = window.matchMedia('(prefers-color-scheme: dark)'); mq.addEventListener('change', restyle);
    return () => { window.removeEventListener('tw-theme', restyle); mq.removeEventListener('change', restyle); map.remove(); mapRef.current = null; };
    // The map is created once; data and view changes are applied by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current as unknown as { getLayer(id: string): unknown; setFilter(id: string, filter: unknown): void } | null;
    if (!ready || detailFromZoom === undefined || !map?.getLayer(POINTS)) return;
    map.setFilter(POINTS, ['step', ['zoom'], ['!', ['in', ['get', 'symbol'], ['literal', ['signal', 'news']]]], detailFromZoom, true]);
  }, [ready, epoch, detailFromZoom]);

  useEffect(() => { const map = mapRef.current; if (ready && map) (map.getSource(POINTS) as unknown as DataSource | undefined)?.setData(pointData); }, [ready, epoch, pointData]);
  useEffect(() => { const map = mapRef.current; if (ready && map) (map.getSource(POLY) as unknown as DataSource | undefined)?.setData(polygonData); }, [ready, epoch, polygonData]);
  useEffect(() => { 
    const map = mapRef.current; 
    if (ready && map) {
      const source = map.getSource(RISK) as unknown as DataSource | undefined;
      if (source) {
        console.log('[DEBUG MapView] Setting risk data directly:', riskData.features.length, 'features');
        source.setData(riskData);
      }
    }
  }, [ready, epoch, riskData]);
  const lineData = useMemo(() => ({ type: 'FeatureCollection', features: (lines ?? []).filter(l => l.coords.length >= 2).map(l => ({ type: 'Feature', id: l.id, properties: { id: l.id, tone: l.tone }, geometry: { type: 'LineString', coordinates: l.coords } })) }), [lines]);
  useEffect(() => { const map = mapRef.current; if (ready && map) (map.getSource(LINES) as unknown as DataSource | undefined)?.setData(lineData); }, [ready, epoch, lineData]);
  useEffect(() => { const map = mapRef.current; if (ready && map) handlers.current.onMapReady?.(map); }, [ready, epoch]);
  useEffect(() => { const map = mapRef.current; if (!map) return; if (doubleClickZoom) map.doubleClickZoom.enable(); else map.doubleClickZoom.disable(); }, [ready, epoch, doubleClickZoom]);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map) return;
    const existing = map.getSource(TERRAIN) as unknown as { updateImage(o: { url: string; coordinates: Quad }): void } | undefined;
    if (!terrainOverlay) { if (map.getLayer(TERRAIN)) map.removeLayer(TERRAIN); if (existing) map.removeSource(TERRAIN); return; }
    if (existing) { existing.updateImage({ url: terrainOverlay.url, coordinates: terrainOverlay.coordinates }); return; }
    // Under the basemap labels, so place names stay crisp on top of the shading.
    const firstLabel = map.getStyle().layers.find((l: { type: string }) => l.type === 'symbol')?.id;
    map.addSource(TERRAIN, { type: 'image', url: terrainOverlay.url, coordinates: terrainOverlay.coordinates });
    map.addLayer({ id: TERRAIN, type: 'raster', source: TERRAIN, paint: { 'raster-opacity': terrainOverlay.opacity ?? 1, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, firstLabel ?? (map.getLayer(`${POLY}-cell-fill`) ? `${POLY}-cell-fill` : undefined));
  }, [ready, epoch, terrainOverlay]);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map) return;
    if (!map.isStyleLoaded()) return;
    const source = map.getSource(TILED_IMAGE) as unknown as { setTiles(tiles: string[]): void } | undefined;
    if (!tileOverlay) {
      if (map.getLayer(TILED_IMAGE)) map.removeLayer(TILED_IMAGE);
      if (source) map.removeSource(TILED_IMAGE);
      return;
    }
    if (source) {
      if (map.getLayer(TILED_IMAGE)) map.removeLayer(TILED_IMAGE);
      map.removeSource(TILED_IMAGE);
    }
    map.addSource(TILED_IMAGE, { type: 'raster', tiles: [tileOverlay.url], tileSize: 256, attribution: tileOverlay.attribution, maxzoom: 16 });
    const firstLabel = map.getStyle().layers.find((layer: { type: string }) => layer.type === 'symbol')?.id;
    map.addLayer({ id: TILED_IMAGE, type: 'raster', source: TILED_IMAGE, paint: { 'raster-opacity': tileOverlay.opacity ?? 1, 'raster-fade-duration': 0 } }, firstLabel);
  }, [ready, epoch, tileOverlay]);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map) return;
    if (terrain3D === undefined) return;
    if (!map.isStyleLoaded()) return;
    const source = map.getSource(DEM);
    if (terrain3D && !source) map.addSource(DEM, { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 15, encoding: 'terrarium', attribution: 'Terrain: Mapzen / AWS Open Data' });
    map.setTerrain(terrain3D ? { source: DEM, exaggeration: 1 } : null);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({ pitch: terrain3D ? 52 : 0, bearing: terrain3D ? -12 : 0, duration: reduceMotion ? 0 : 700 });
    if (!terrain3D && map.getSource(DEM)) map.removeSource(DEM);
  }, [ready, epoch, terrain3D]);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map) return;
    const existing = map.getSource(IMAGE) as unknown as { updateImage(o: { url: string; coordinates: Quad }): void } | undefined;
    if (!imageOverlay) { if (map.getLayer(IMAGE)) map.removeLayer(IMAGE); if (existing) map.removeSource(IMAGE); return; }
    if (existing) { existing.updateImage({ url: imageOverlay.url, coordinates: imageOverlay.coordinates }); return; }
    map.addSource(IMAGE, { type: 'image', url: imageOverlay.url, coordinates: imageOverlay.coordinates });
    map.addLayer({ id: IMAGE, type: 'raster', source: IMAGE, paint: { 'raster-opacity': imageOverlay.opacity ?? 1, 'raster-fade-duration': 0 } }, map.getLayer(`${POLY}-cell-fill`) ? `${POLY}-cell-fill` : undefined);
  }, [ready, epoch, imageOverlay]);
  useEffect(() => { const map = mapRef.current; if (ready && map?.getLayer(POINTS_SEL)) map.setFilter(POINTS_SEL, ['==', ['get', 'id'], selectedId ?? '__none__']); }, [ready, epoch, selectedId]);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // Only when the style or the colour override really changed since the map was built (or last restyled).
    if (applied.current.style === externalBasemapStyle && applied.current.override === colorsOverride) return;
    applied.current = { style: externalBasemapStyle, override: colorsOverride };
    const colors: MapColors = { ...readMapColors(), ...colorsOverride };
    colorsRef.current = colors;
    for (const kind of ['signal', 'signal_likely', 'signal_source', 'report', 'verified', 'responding', 'contained', 'closed', 'officer', 'task', 'me', 'news']) if (map.hasImage(kind)) map.removeImage(kind);
    // Listen first: a style with only raster sources can finish loading before the next line runs.
    map.once('style.load', () => { install(map, colors); setReady(false); setReady(true); setEpoch(n => n + 1); });
    map.setStyle((externalBasemapStyle ?? basemapStyle(colors, isDark())) as StyleSpecification);
  }, [ready, externalBasemapStyle, colorsOverride]);
  useEffect(() => {
    const map = mapRef.current; if (!ready || !map || !bounds) return;
    if (fitBoundsKey !== undefined) {
      if (lastFitBoundsKey.current === fitBoundsKey) return;
      lastFitBoundsKey.current = fitBoundsKey;
    }
    map.fitBounds(bounds, { padding: 48, maxZoom: 13, animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches });
  }, [ready, bounds, fitBoundsKey]);

  return (
    <div className={`relative overflow-hidden rounded-panel border border-line ${className}`}>
      <div ref={host} role="region" aria-label={label} aria-describedby="map-help" tabIndex={0} style={{ position: 'absolute', inset: 0 }} data-testid="map" data-ready={ready} data-points={pointData.features.length} data-risk-cells={riskCells.length} data-polygons={polygonData.features.length} />
      <p id="map-help" className="sr-only">{t('map.help', 'Arrow keys move the map. Plus and minus zoom. The same information is listed beside the map.')}</p>
      {failed && <div role="alert" className="absolute inset-x-3 top-3 rounded-rq border border-warn bg-warn-tint p-3 text-sm text-ink">{t('map.failed', 'The map background could not be loaded. The list beside the map still works.')}</div>}
      {children}
    </div>
  );
}
