// The 2D survey sheet frame (BUILD_SPEC.md 2.19; concept A drawSheet L733-759): neat line, degree ticks, the area's 11 km grid, scale bar and north arrow.
// Loaded only when the map is drawn as the 2D sheet. Everything drawn is numbers and fixed letters computed here, so the markup is built as a string.
import { useEffect, useRef } from 'react';
import type * as maplibregl from 'maplibre-gl';

type Map = InstanceType<typeof maplibregl.Map>;
const INK = 'var(--m-ink)', PAPER = 'var(--m-paper)';

function dms(value: number, axis: 'E' | 'N'): string {
  const a = Math.abs(value), d = Math.floor(a + 1e-9), m = Math.round((a - d) * 60);
  return `${d}°${String(m).padStart(2, '0')}′ ${axis}`;
}

/** The point `km` east of `from` (twmap.js `dest`, bearing 90). */
const eastOf = (from: [number, number], km: number): [number, number] => [from[0] + km / (111.32 * Math.cos((from[1] * Math.PI) / 180)), from[1]];

/** The sheet's drawing for one map state. `gridBox` is the open area's cell box [W, S, E, N]; `top` is the height of a banner over the map. */
export function sheetMarkup(map: Pick<Map, 'project' | 'unproject' | 'getBounds' | 'getZoom' | 'getBearing'>, w: number, h: number, phone: boolean, gridBox: [number, number, number, number] | null, top = 0): string {
  const nb = map.getBearing(), P = (lon: number, lat: number) => map.project([lon, lat]);
  const nx = phone ? 34 : w - 34, ny = phone ? 84 + top : h - 46;
  let s = `<g transform="translate(${nx},${ny}) rotate(${-nb})"><circle r="16" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/><path d="M0-12 5 6 0 2-5 6Z" fill="${INK}"/><text y="-19" text-anchor="middle" font-weight="800" font-size="11" fill="${INK}" transform="rotate(${nb} 0 -23)">N</text></g>`;
  if (phone) return s;
  const b = map.getBounds(), z = map.getZoom(), lab: string[] = [], c = b.getCenter();
  // Tick step: the finest whole step that keeps labels 90 px apart, so a wide view does not print labels over each other.
  const ppd = Math.abs(P(c.lng + 1, c.lat).x - P(c.lng, c.lat).x) || 1, st = [1 / 60, 1 / 12, 0.25, 0.5, 1, 2, 5].find(v => v * ppd >= 90) ?? 5;
  for (let lon = Math.ceil(b.getWest() / st) * st; lon <= b.getEast(); lon += st) {
    const x = P(lon, c.lat).x; if (x < 90 || x > w - 90) continue;
    s += `<line x1="${x}" x2="${x}" y1="${top}" y2="${top + 8}" stroke="${INK}"/><line x1="${x}" x2="${x}" y1="${h - 8}" y2="${h}" stroke="${INK}"/>`;
    lab.push(`<text x="${x}" y="${top + 20}" text-anchor="middle">${dms(lon, 'E')}</text>`);
  }
  for (let lat = Math.ceil(b.getSouth() / st) * st; lat <= b.getNorth(); lat += st) {
    const y = P(c.lng, lat).y; if (y < top + 120 || y > h - 120) continue;
    s += `<line y1="${y}" y2="${y}" x1="0" x2="8" stroke="${INK}"/><line y1="${y}" y2="${y}" x1="${w - 8}" x2="${w}" stroke="${INK}"/>`;
    lab.push(`<text x="12" y="${y + 4}">${dms(lat, 'N')}</text>`);
  }
  s += `<rect x="3" y="${top + 3}" width="${w - 6}" height="${h - top - 6}" fill="none" stroke="${INK}" stroke-width="1.2"/>`;
  if (gridBox) {
    const [W, S0, E, N] = gridBox;
    for (let i = 0; i <= 5; i++) {
      const lon = W + i * 0.1, p0 = P(lon, N), p1 = P(lon, S0);
      s += `<line x1="${p0.x}" y1="${p0.y}" x2="${p1.x}" y2="${p1.y}" stroke="${INK}" stroke-width=".7" stroke-dasharray="1 3"/>`;
      if (i < 5) { const q = P(lon + 0.05, N); lab.push(`<text x="${q.x}" y="${q.y - 8}" text-anchor="middle" font-weight="800" font-size="13">${'ABCDE'[i]}</text>`); }
    }
    for (let j = 0; j <= 5; j++) {
      const lat = N - j * 0.1, p0 = P(W, lat), p1 = P(E, lat);
      s += `<line x1="${p0.x}" y1="${p0.y}" x2="${p1.x}" y2="${p1.y}" stroke="${INK}" stroke-width=".7" stroke-dasharray="1 3"/>`;
      if (j < 5) { const q = P(W, lat - 0.05); lab.push(`<text x="${q.x - 10}" y="${q.y + 5}" text-anchor="end" font-weight="800" font-size="13">${j + 1}</text>`); }
    }
  }
  const km = z > 11.5 ? 1 : z > 10 ? 5 : z > 8.5 ? 10 : 25, x0 = w - 200, m0 = map.unproject([x0, h - 22]), dx = map.project(eastOf([m0.lng, m0.lat], km)).x - x0;
  s += `<g transform="translate(${x0 - dx - 60},${h - 22})"><rect width="${dx}" height="5" fill="${PAPER}" stroke="${INK}"/><rect width="${dx / 2}" height="5" fill="${INK}"/><text y="-5" font-size="10.5">0</text><text x="${dx}" y="-5" font-size="10.5" text-anchor="middle">${km} km</text></g>`;
  return s + `<g font-family="Atk, system-ui, sans-serif" font-size="11" fill="${INK}" paint-order="stroke" stroke="${PAPER}" stroke-width="3">${lab.join('')}</g>`;
}

export default function SheetFrame({ map, gridBox, phone, top = 0 }: { map: Map; gridBox: [number, number, number, number] | null; phone: boolean; top?: number }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const draw = () => {
      const node = svg.current; if (!node || !node.clientWidth) return;
      const w = node.clientWidth, h = node.clientHeight;
      node.setAttribute('viewBox', `0 0 ${w} ${h}`); node.innerHTML = sheetMarkup(map, w, h, phone, gridBox, top);
    };
    draw();
    map.on('move', draw);
    const observer = new ResizeObserver(draw); if (svg.current) observer.observe(svg.current);
    return () => { map.off('move', draw); observer.disconnect(); };
  }, [map, gridBox, phone, top]);
  return <svg id="sheet" ref={svg} aria-hidden="true" data-testid="sheet-frame" fontFamily="Atk, system-ui, sans-serif" />;
}
