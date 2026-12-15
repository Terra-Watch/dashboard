// Pattern images for the map: level is never colour alone (BUILD_SPEC.md 1.6, concept A L494-507). Drawn on a canvas, pixelRatio 1.
import type { MapMode, MapTokens } from './mapTokens.ts';
import { mapTokens } from './mapTokens.ts';

export type PatternImage = { width: number; height: number; data: Uint8Array };

function canvas(size: number): { g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D; read: () => PatternImage } {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  return { g, read: () => ({ width: size, height: size, data: new Uint8Array(g.getImageData(0, 0, size, size).data.buffer) }) };
}

/** Hatch lines run bottom-left to top-right; cross adds top-left to bottom-right; drawn at offsets -s, 0, s so tiles join. */
function hatch(ink: string, width: number, size: number, cross = false, bg?: string): PatternImage {
  const { g, read } = canvas(size);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
  g.strokeStyle = ink; g.lineWidth = width;
  for (const o of [-size, 0, size]) {
    g.beginPath(); g.moveTo(o, size); g.lineTo(o + size, 0); g.stroke();
    if (cross) { g.beginPath(); g.moveTo(o, 0); g.lineTo(o + size, size); g.stroke(); }
  }
  return read();
}

function dots(ink: string, r: number, size: number, two = false): PatternImage {
  const { g, read } = canvas(size);
  g.fillStyle = ink;
  for (const [a, b] of two ? [[size * 0.25, size * 0.25], [size * 0.75, size * 0.75]] : [[size / 2, size / 2]]) { g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); }
  return read();
}

function trees(t: MapTokens): PatternImage {
  const { g, read } = canvas(24);
  g.fillStyle = t.fland[0]; g.fillRect(0, 0, 24, 24);
  g.fillStyle = t.tree;
  for (const [x, y] of [[5, 6], [17, 15]]) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); g.fillRect(x - 0.5, y + 1.5, 1, 2.5); }
  return read();
}

/** Inks of the 2D overprint hatch (1.5): day and night own colours, Sunlight black. */
export const overprintInk = (mode: MapMode, t: MapTokens): Record<'moderate' | 'high' | 'extreme', string> =>
  mode === 'sun' ? { moderate: '#000000', high: '#000000', extreme: '#000000' } : { moderate: '#b88600', high: '#d4580a', extreme: t.level.extreme[0] };

export function patternImages(mode: MapMode): Record<string, PatternImage> {
  const t = mapTokens(mode), w = mode === 'sun' ? 1.4 : 1, o = overprintInk(mode, t);
  return {
    'p-moderate': hatch(t.level.moderate[1], 1.3 * w, 12), 'p-high': hatch(t.level.high[1], 1.5 * w, 6), 'p-extreme': hatch(t.level.extreme[1], 1.4 * w, 6, true),
    'o-moderate': hatch(o.moderate, 1.5 * w, 12), 'o-high': hatch(o.high, 1.5 * w, 6), 'o-extreme': hatch(o.extreme, 1.4 * w, 6, true),
    't-trees': trees(t),
    'p-band3': dots(t.band[3][1], 1.1, 6, true), 'p-band2': dots(t.band[2][1], 1, 9), 'p-band1': dots(t.band[1][1], 0.8, 10),
    'p-burned': hatch(t.burned, 1.3, 7), 'p-look': hatch(t.mInk, 1.2, 7),
  };
}

export const PATTERN_IDS = ['p-moderate', 'p-high', 'p-extreme', 'o-moderate', 'o-high', 'o-extreme', 't-trees', 'p-band3', 'p-band2', 'p-band1', 'p-burned', 'p-look'] as const;
