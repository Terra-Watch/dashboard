// The ground section X-X' (BUILD_SPEC.md 2.17; concept A drawCut L784-814): the land's height along a line, drawn under the map (desk) or above the reading in the open sheet (phone).
// A lazy chunk. The drawing is hidden from assistive technology; the header carries the facts and the reading repeats them in words.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { elevationAt } from './elevation';
import { layoutSection, makeLatest, sampleSection, type Heights, type LonLat, type Section, type SectionMark, type SectionPoint, type Skin } from './section';

type Props = {
  path: readonly LonLat[]; title: string;
  /** 220 by default; 260 region, 240 area or spread, 120 around, 160 stations. */
  samples?: number;
  /** The skin (forest, level, band, burned) at a point of the line, or null. */
  skinAt?: (p: SectionPoint) => Skin | null;
  marks?: readonly SectionMark[];
  /** Heights from the shipped DEM unless a screen gives its own (tests do). */
  heights?: Heights;
  /** Called with the sampled section, for the climb figures in the reading. */
  onSection?: (section: Section) => void;
};

const NO_SKIN = () => null;
const demHeights: Heights = (lon, lat) => elevationAt(lon, lat, 12);

export default function GroundSection({ path, title, samples = 220, skinAt = NO_SKIN, marks, heights = demHeights, onSection }: Props) {
  const [section, setSection] = useState<Section | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const svg = useRef<SVGSVGElement>(null);
  const latest = useRef(makeLatest());
  const pathKey = JSON.stringify(path);

  useLayoutEffect(() => {
    const node = svg.current; if (!node) return;
    const read = () => setSize({ w: node.clientWidth, h: node.clientHeight });
    read();
    const watch = new ResizeObserver(read); watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    const token = latest.current.next();
    setSection(null);
    void sampleSection(path, samples, heights, () => latest.current.isCurrent(token)).then(done => {
      if (!done || !latest.current.isCurrent(token)) return;
      setSection(done); onSection?.(done);
    });
    return () => { latest.current.next(); };   // leaving or changing the line makes the running request stale
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathKey, samples, heights]);

  const draw = section && section.pts.length > 1 && size.w > 0 && size.h > 0 ? layoutSection(section, size.w, size.h, skinAt, marks) : null;
  return (
    <div className="prof" data-ready={draw ? 'true' : 'false'}>
      <div className="prof-h">
        <b>Ground section</b><span className="profS">{title}</span>
        <span className="sp">{draw ? `${draw.total} · height ×${draw.ex}` : ''}</span>
      </div>
      <svg ref={svg} className="cut" aria-hidden="true" viewBox={`0 0 ${size.w || 1} ${size.h || 1}`}>
        {draw && (
          <>
            <rect width={size.w} height={size.h} fill="var(--c-panel)" />
            <path d={draw.ground} fill="var(--c-raise)" />
            {draw.skins.map((s, i) => <path key={i} d={s.d} fill={`url(#${s.fill})`} stroke="var(--c-ink2)" strokeWidth=".5" />)}
            <path d={draw.line} fill="none" stroke="var(--c-ink)" strokeWidth="1.3" />
            <text x={size.w - 20} y={draw.hiY - 3} textAnchor="end" fontSize="10.5" fill="var(--c-ink3)">{Math.round(draw.hi)} m</text>
            {draw.marks.map((m, i) => <Mark key={i} {...m} />)}
          </>
        )}
      </svg>
    </div>
  );
}

function Mark({ type, x, y, label }: { type: SectionMark['type']; x: number; y: number; label?: string }) {
  if (type === 'end') return <g transform={`translate(${x},${y})`}><rect x="-9" y="-9" width="18" height="18" fill="var(--c-panel)" stroke="var(--c-ink)" strokeWidth="1.4" /><text y="4" textAnchor="middle" fontWeight="700" fontSize="11" fill="var(--c-ink)">{label}</text></g>;
  if (type === 'det') return <g transform={`translate(${x},${y - 10})`}><rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="var(--c-panel)" stroke="var(--unconf)" strokeWidth="2" strokeDasharray="3 2" /><text x="11" y="4" fontSize="11.5" fontWeight="600" fill="var(--c-ink)">{label}</text></g>;
  if (type === 'you') return <g transform={`translate(${x},${y - 6})`}><circle r="5" fill="var(--c-ink)" stroke="var(--c-panel)" strokeWidth="2" /><text x="9" y="4" fontSize="11.5" fontWeight="700" fill="var(--c-ink)">you</text></g>;
  return <g transform={`translate(${x},${y})`}><line y1="-24" y2="-2" stroke="var(--c-ink)" strokeWidth="1.2" /><circle cy="-24" r="2.5" fill="var(--c-ink)" /></g>;
}
