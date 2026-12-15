// The ground section's numbers (BUILD_SPEC.md 2.17; concept A sectionAlong and drawCut L762-814). Pure, so the unit test can reach them.
// The drawing is in GroundSection.tsx; the tile reading that gives heights is in elevation.ts.
export type LonLat = [number, number];
export type SectionPoint = { lon: number; lat: number; km: number; e: number | null };
export type Section = { pts: SectionPoint[]; tot: number };
/** What the ground carries along the line, drawn as a band above it. `fill` is a pattern id from Patterns.tsx; `h` is the band's thickness in px. */
export type Skin = { fill: string; h: number };
export type Run = { key: string | null; skin: Skin | null; from: number; to: number };
export type SectionMark = { type: 'end' | 'flag' | 'det' | 'you'; km: number; label?: string; lift?: number };
export type Heights = (lon: number, lat: number) => Promise<number | null>;

/** Kilometres between two points (equirectangular, as the concept: good for sections of a few hundred km). */
export function legKm(a: LonLat, b: LonLat): number {
  const k = Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * 111.32 * k, (b[1] - a[1]) * 110.57);
}

/** `n + 1` evenly spaced points along a polyline, with the distance from its start. */
export function pointsAlong(path: readonly LonLat[], n: number): Array<Omit<SectionPoint, 'e'>> {
  if (path.length < 2 || n < 1) return [];
  const legs: number[] = []; let tot = 0;
  for (let i = 1; i < path.length; i++) { const d = legKm(path[i - 1], path[i]); legs.push(d); tot += d; }
  const out: Array<Omit<SectionPoint, 'e'>> = [];
  for (let s = 0; s <= n; s++) {
    let want = (tot * s) / n, i = 0;
    while (i < legs.length - 1 && want > legs[i]) { want -= legs[i]; i++; }
    const t = legs[i] ? want / legs[i] : 0, a = path[i], b = path[i + 1];
    out.push({ lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t, km: (tot * s) / n });
  }
  return out;
}

/** Sequence guard: only the newest request may draw. `next()` starts a request and returns its token; an older token is no longer current. */
export function makeLatest() {
  let seq = 0;
  return { next: () => ++seq, isCurrent: (token: number) => token === seq };
}

/** Heights along the path, one request at a time. Returns null when a newer request has started, so a slow old section never draws over a new one. */
export async function sampleSection(path: readonly LonLat[], n: number, heights: Heights, isCurrent: () => boolean): Promise<Section | null> {
  const base = pointsAlong(path, n);
  const pts: SectionPoint[] = [];
  for (const p of base) {
    const e = await heights(p.lon, p.lat);
    if (!isCurrent()) return null;
    pts.push({ ...p, e });
  }
  return { pts, tot: base.length ? base[base.length - 1].km : 0 };
}

/** Stretches of the line that carry the same skin; a run starts wherever the skin (or its absence) changes. */
export function runsOf(pts: readonly SectionPoint[], skinAt: (p: SectionPoint) => Skin | null): Run[] {
  const runs: Run[] = []; let cur: Run | null = null;
  pts.forEach((p, i) => {
    const skin = skinAt(p), key = skin ? skin.fill : null;
    if (!cur || cur.key !== key) { cur = { key, skin, from: i, to: i }; runs.push(cur); } else cur.to = i;
  });
  return runs;
}

/** "height ×N": how much taller the drawing is than the land, rounded, never under 1. `plotW` and `plotH` are the drawing's width and height in px, `span` the metres of height it holds. */
export function exaggeration(totKm: number, plotW: number, span: number, plotH: number): number {
  return Math.max(1, Math.round(((totKm * 1000) / plotW) / (span / plotH)));
}

export type SectionDraw = {
  line: string; ground: string; skins: Array<{ d: string; fill: string }>;
  marks: Array<{ type: SectionMark['type']; x: number; y: number; label?: string }>;
  hi: number; hiY: number; lo: number; ex: number; total: string;
};

/** Everything `drawCut` computes for a drawing of `W` by `H` px. */
export function layoutSection(sec: Section, W: number, H: number, skinAt: (p: SectionPoint) => Skin | null, marks: readonly SectionMark[] = []): SectionDraw {
  const top = 14, base = H - 14, x0 = 18, right = 18, plotH = base - top - 6, plotW = W - x0 - right;
  const es = sec.pts.map(p => p.e ?? 0), lo = Math.min(...es), hi = Math.max(...es), span = Math.max(hi - lo, 60);
  const x = (km: number) => x0 + (km / (sec.tot || 1)) * plotW, y = (e: number) => base - ((e - lo) / span) * plotH;
  const f = (n: number) => n.toFixed(1);
  const line = sec.pts.map((p, i) => `${i ? 'L' : 'M'}${f(x(p.km))},${f(y(p.e ?? lo))}`).join('');
  const ground = `M${x0},${f(y(sec.pts[0].e ?? lo))}L${line.slice(1)}L${W - right},${H}L${x0},${H}Z`;
  const skins = runsOf(sec.pts, skinAt).filter(r => r.skin).map(r => {
    const seg = sec.pts.slice(r.from, Math.min(r.to + 1, sec.pts.length - 1) + 1);
    const upper = seg.map((p, i) => `${i ? 'L' : 'M'}${f(x(p.km))},${f(y(p.e ?? lo) - r.skin!.h)}`).join('');
    const lower = seg.slice().reverse().map(p => `L${f(x(p.km))},${f(y(p.e ?? lo) + 1)}`).join('');
    return { d: `${upper}${lower}Z`, fill: r.skin!.fill };
  });
  const placed = marks.map(m => {
    const p = sec.pts.reduce((b, q) => (Math.abs(q.km - m.km) < Math.abs(b.km - m.km) ? q : b), sec.pts[0]);
    return { type: m.type, x: x(p.km), y: y(p.e ?? lo) - (m.lift ?? 0), label: m.label };
  });
  return { line, ground, skins, marks: placed, hi, hiY: y(hi), lo, ex: exaggeration(sec.tot, plotW, span, plotH), total: `${sec.tot.toFixed(sec.tot < 10 ? 1 : 0)} km` };
}
