// The hidden SVG defs behind every level swatch, row mark and ground section (BUILD_SPEC.md 1.6; concept A L509-517).
// Colours come from tokens.dtcg.json for the current mode, so a mode change re-renders the defs.
import { useEffect, useState } from 'react';
import tokens from '../tokens.dtcg.json';
import { resolveTheme, type ThemeMode } from '../theme';

type Level = [string, string, number, number];
const currentMode = (): ThemeMode => {
  const forced = document.documentElement.getAttribute('data-theme');
  if (forced === 'day' || forced === 'night' || forced === 'sun') return forced;
  return resolveTheme('system', window.matchMedia('(prefers-color-scheme: dark)').matches);
};
const clamp = (n: number) => Math.min(1, n);

export function Patterns() {
  const [mode, setMode] = useState<ThemeMode>(currentMode);
  useEffect(() => {
    const update = () => setMode(currentMode());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    window.addEventListener('tw-theme', update); mq.addEventListener('change', update);
    return () => { window.removeEventListener('tw-theme', update); mq.removeEventListener('change', update); };
  }, []);
  const t = tokens[mode];
  const bg = t.map.bg.$value, fland = t.map.forestLand as unknown as [string, number];
  const lv = t.levels as unknown as Record<'moderate' | 'high' | 'extreme', Level>;
  const bd = t.bands as unknown as Record<'band1' | 'band2' | 'band3', [string, string]>;
  const burned = mode === 'night' ? '#e6e6e6' : '#111111', look = t.map.mInk.$value;
  const hatch = (key: 'moderate' | 'high' | 'extreme', size: number, width: number, cross: boolean) => (
    <pattern id={`sp-${key}`} width={size} height={size} patternUnits="userSpaceOnUse">
      <rect width={size} height={size} fill={bg} />
      <rect width={size} height={size} fill={lv[key][0]} opacity={clamp(lv[key][2] + 0.25)} />
      <path d={`M-${size} ${size} 0 0M0 ${size} ${size} 0M${size} ${size} ${2 * size} 0${cross ? `M-${size} 0 0 ${size}M0 0 ${size} ${size}M${size} 0 ${2 * size} ${size}` : ''}`} stroke={lv[key][1]} strokeWidth={width} fill="none" />
    </pattern>
  );
  const dots = (id: string, size: number, fill: string, ink: string, r: number, two: boolean, opacity: number) => (
    <pattern id={id} width={size} height={size} patternUnits="userSpaceOnUse">
      <rect width={size} height={size} fill={bg} />
      <rect width={size} height={size} fill={fill} opacity={opacity} />
      {(two ? [[size * 0.25, size * 0.25], [size * 0.75, size * 0.75]] : [[size / 2, size / 2]]).map(([x, y]) => <circle key={x} cx={x} cy={y} r={r} fill={ink} />)}
    </pattern>
  );
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <defs>
        {hatch('moderate', 12, 1.3, false)}{hatch('high', 6, 1.5, false)}{hatch('extreme', 6, 1.4, true)}
        <pattern id="sp-none" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill={bg} /><rect width="8" height="8" fill={fland[0]} opacity={clamp(fland[1] + 0.25)} /></pattern>
        {dots('sp-band3', 6, bd.band3[0], bd.band3[1], 1.1, true, 0.75)}{dots('sp-band2', 9, bd.band2[0], bd.band2[1], 1, false, 0.6)}{dots('sp-band1', 10, bd.band1[0], bd.band1[1], 0.8, false, 0.45)}
        <pattern id="sp-burned" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill={bg} /><path d="M0 0 7 7" stroke={burned} strokeWidth="1.3" /></pattern>
        <pattern id="sp-look" width="7" height="7" patternUnits="userSpaceOnUse"><rect width="7" height="7" fill={bg} /><path d="M-7 7 0 0M0 7 7 0M7 7 14 0" stroke={look} strokeWidth="1.2" /></pattern>
      </defs>
    </svg>
  );
}
