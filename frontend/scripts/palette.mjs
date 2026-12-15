// Single source of the colour tokens (concept A, scheme S2 Paper: docs/redesign/v2/concept-a.html L437-486, BUILD_SPEC.md section 1).
// Writes src/ui/palette.generated.css and src/ui/tokens.dtcg.json, and fails if a contrast or colour-blind rule is broken.
// Open-source tooling: colorjs.io (MIT). Run: node scripts/palette.mjs [--write] [--report]
import Color from 'colorjs.io';
import { writeFileSync } from 'node:fs';

// Chrome has no hue of its own: colour is kept for fire meaning (levels, spread bands) and the one blue for "not confirmed".
const chrome = {
  day: { bar: '#f2f2f0', panel: '#ffffff', raise: '#efefed', line: '#dcdcd8', line2: '#9b9c98', ink: '#141516', ink2: '#45474b', ink3: '#5f6266', sel: '#141516', 'sel-ink': '#ffffff', shadow: 'rgba(0,0,0,.14)' },
  night: { bar: '#101112', panel: '#17181a', raise: '#212224', line: '#2e3033', line2: '#505257', ink: '#e4e4e1', ink2: '#aeb0b4', ink3: '#8e9095', sel: '#e4e4e1', 'sel-ink': '#17181a', shadow: 'rgba(0,0,0,.6)' },
  sun: { bar: '#ffffff', panel: '#ffffff', raise: '#ececec', line: '#7a7a7a', line2: '#000000', ink: '#000000', ink2: '#1a1a1a', ink3: '#333333', sel: '#000000', 'sel-ink': '#ffffff', shadow: 'rgba(0,0,0,.25)' },
};
const scheme = { day: 'light', night: 'dark', sun: 'light' };

// The natural map (concept A NATURAL) and the unconfirmed blue; map code reads these from tokens.dtcg.json in phase 3.
const natural = {
  day: { bg: '#e9e6cf', relief: [[0, '#d0e4b4'], [150, '#dbe8bf'], [300, '#e7e9d0'], [500, '#e8dec2'], [700, '#dfcaa6'], [900, '#d2b294'], [1200, '#c39f8a']], reliefOpacity: 0.92,
    hillshade: ['#33465a', '#fffbe6', '#6b6658', 0.5], sky: '#cfe0ee', water: '#8ec8ee', waterLine: '#2a84d0', farm: ['#f0e9c6', 0.5], grass: ['#d2e2a4', 0.5], wood: ['#8cc06d', 0.62], urban: ['#e2cfc7', 0.85],
    forestLand: ['#4f9444', 0.5], forestEdge: '#2c6626', road: '#ffffff', roadCasing: '#5b4632', town: '#1c1b18', halo: 'rgba(255,252,236,.92)', mInk: '#1c1b18', mPaper: '#fffdf2', unconf: '#2550d0', contour: '#a35f2a', tree: '#2f6e28' },
  night: { bg: '#1e2722', relief: [[0, '#1d3324'], [150, '#22392a'], [300, '#2b3b2a'], [500, '#38392b'], [700, '#423a2d'], [900, '#4a3d31'], [1200, '#504237']], reliefOpacity: 1,
    hillshade: ['#020305', '#7f93a6', '#141a1c', 0.62], sky: '#0c1420', water: '#1d527f', waterLine: '#4aa2ea', farm: ['#3b3a22', 0.6], grass: ['#2f4126', 0.6], wood: ['#1f4d2b', 0.8], urban: ['#3d3538', 0.85],
    forestLand: ['#2f7a3d', 0.55], forestEdge: '#8fd08a', road: '#d9d3c4', roadCasing: '#080808', town: '#f0ece0', halo: 'rgba(14,20,17,.92)', mInk: '#f0ece0', mPaper: '#141a16', unconf: '#7e9dff', contour: '#b88a55', tree: '#9ad08a' },
  sun: { bg: '#f8f1d6', relief: [[0, '#c7e5a0'], [150, '#d9eca2'], [300, '#efe9a0'], [500, '#f1d58f'], [700, '#e8bd7e'], [900, '#d9a272'], [1200, '#c78f6c']], reliefOpacity: 1,
    hillshade: ['#18222e', '#ffffff', '#555048', 0.8], sky: '#bcd8f0', water: '#58adef', waterLine: '#0a5fc2', farm: ['#f6e795', 0.7], grass: ['#c8e080', 0.65], wood: ['#5fae45', 0.75], urban: ['#dcc3b8', 0.9],
    forestLand: ['#3b8f33', 0.6], forestEdge: '#14480f', road: '#ffffff', roadCasing: '#000000', town: '#000000', halo: '#ffffff', mInk: '#000000', mPaper: '#ffffff', unconf: '#0f3cc4', contour: '#8a4515', tree: '#2f6e28' },
};
// Level = [fill, hatch ink, fill opacity, hatch opacity]. Sunlight: fill opacity + .08, hatch opacity 1, hatch ink black (L484).
const levels = {
  day: { moderate: ['#f2c12e', '#5c4200', 0.38, 0.75], high: ['#ec6f12', '#4a1a00', 0.42, 0.8], extreme: ['#b5102a', '#33000b', 0.48, 0.85] },
  night: { moderate: ['#f2c12e', '#5c4200', 0.38, 0.75], high: ['#ec6f12', '#4a1a00', 0.42, 0.8], extreme: ['#e0364c', '#33000b', 0.48, 0.85] },
  sun: { moderate: ['#f2c12e', '#000000', 0.46, 1], high: ['#ec6f12', '#000000', 0.5, 1], extreme: ['#b5102a', '#000000', 0.56, 1] },
};
const bands = { day: { band3: ['#b5102a', '#2a0008'], band2: ['#ec6f12', '#3f1600'], band1: ['#f2c12e', '#4d3800'] }, night: { band3: ['#d42a40', '#2a0008'], band2: ['#ec6f12', '#3f1600'], band1: ['#f2c12e', '#4d3800'] }, sun: { band3: ['#b5102a', '#2a0008'], band2: ['#ec6f12', '#3f1600'], band1: ['#f2c12e', '#4d3800'] } };

const ratio = (a, b) => new Color(a).contrast(new Color(b), 'WCAG21');
const problems = [];
const rows = [];
const need = (theme, label, fg, bg, min) => { const r = ratio(fg, bg); rows.push([theme, label, r]); if (r < min) problems.push(`${theme}: ${label} = ${r.toFixed(2)} (needs ${min})`); return r; };

// Owner decision 2026-12-15: concept A's own control border grey (line2) is kept although it is 2.3 to 2.5 against the bars in day and night (WCAG 1.4.11 asks 3); on the panel at night it measures 2.27, so the limit is 2.2.
// Only this one border check is relaxed; every text, level and map check below keeps its full limit. Sunlight line2 is black and passes 3.
const LINE2_MIN = 2.2;
for (const mode of ['day', 'night', 'sun']) {
  const c = chrome[mode], n = natural[mode];
  for (const bg of ['bar', 'panel', 'raise']) {
    need(mode, `ink/${bg}`, c.ink, c[bg], 7);
    need(mode, `ink2/${bg}`, c.ink2, c[bg], 4.5);
    need(mode, `ink3/${bg}`, c.ink3, c[bg], 4.5);
    need(mode, `unconf/${bg}`, n.unconf, c[bg], 4.5);
  }
  for (const bg of ['bar', 'panel']) need(mode, `line2/${bg} (control border, relaxed)`, c.line2, c[bg], LINE2_MIN);
  need(mode, 'sel-ink/sel', c['sel-ink'], c.sel, 4.5);
  need(mode, 'mInk/mPaper', n.mInk, n.mPaper, 7);
  need(mode, 'town/map bg', n.town, n.bg, 4.5);
  need(mode, 'unconf/mPaper (map)', n.unconf, n.mPaper, 4.5);
}
// Level fills part by brightness as well as hue: Moderate > High > Extreme in OKLCH lightness, in every mode.
for (const mode of ['day', 'night', 'sun']) {
  const L = k => new Color(levels[mode][k][0]).to('oklch').coords[0];
  if (!(L('moderate') > L('high') && L('high') > L('extreme'))) problems.push(`${mode}: level fills are not ordered by brightness (Moderate > High > Extreme)`);
}

// Colour-blind check (deltaE2000 under simulated protan, deutan, tritan).
const M = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const sim = (hexv, m) => { const [r, g, b] = new Color(hexv).to('srgb-linear').coords; const v = m.map(row => row[0] * r + row[1] * g + row[2] * b); return new Color('srgb-linear', v.map(x => Math.min(1, Math.max(0, x)))); };
// Floors are the values measured for concept A's own level colours (1 decimal, rounded down). They guard against regressions; the colours are not tuned.
const LEVEL_FLOOR = { day: { protan: 19.5, deutan: 12.7, tritan: 18.7 }, night: { protan: 19.5, deutan: 12.5, tritan: 8.1 }, sun: { protan: 19.5, deutan: 12.7, tritan: 18.7 } };
const cvd = [];
for (const mode of ['day', 'night', 'sun']) {
  const l = levels[mode], pairs = [[l.moderate[0], l.high[0]], [l.high[0], l.extreme[0]]];
  for (const [name, m] of Object.entries(M)) {
    const min = Math.min(...pairs.map(([a, b]) => sim(a, m).deltaE(sim(b, m), '2000')));
    cvd.push([mode, 'levels', name, min]);
    if (min < LEVEL_FLOOR[mode][name]) problems.push(`${mode} levels under ${name}: closest adjacent pair deltaE ${min.toFixed(1)} (floor ${LEVEL_FLOOR[mode][name]})`);
  }
}
if (process.argv.includes('--report')) {
  console.log('Contrast (WCAG 2.1)'); for (const [th, n, r] of rows) console.log(`${th.padEnd(5)} ${n.padEnd(42)} ${r.toFixed(2)}`);
  console.log('\nColour-blind minimum deltaE2000'); for (const [th, k, n, v] of cvd) console.log(`${th.padEnd(5)} ${k.padEnd(16)} ${n.padEnd(7)} ${v.toFixed(2)}`);
}
if (problems.length) { console.error('PALETTE PROBLEMS:\n' + problems.join('\n')); process.exit(1); }

const mapVars = n => ({ 'm-ink': n.mInk, 'm-paper': n.mPaper, unconf: n.unconf });
const block = mode => Object.entries({ ...chrome[mode], ...mapVars(natural[mode]) })
  .map(([k, v]) => `  ${k === 'unconf' ? '--unconf' : k.startsWith('m-') ? `--${k}` : `--c-${k}`}: ${v};`).join('\n');
const modeBlock = (mode, sel) => `${sel} {\n  color-scheme: ${scheme[mode]};\n${block(mode)}\n}`;
const css = `/* GENERATED by scripts/palette.mjs. Do not edit by hand; edit the script and run: node scripts/palette.mjs --write */
${modeBlock('day', ":root, [data-theme='day']")}
@media (prefers-color-scheme: dark) {
${modeBlock('night', ":root:not([data-theme])").replace(/^/gm, '  ')}
}
${modeBlock('night', "[data-theme='night']")}
${modeBlock('sun', "[data-theme='sun']")}
`;
const tok = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { $type: 'color', $value: v }]));
const dtcg = Object.fromEntries(['day', 'night', 'sun'].map(m => [m, {
  chrome: tok(chrome[m]),
  map: { ...tok(Object.fromEntries(Object.entries(natural[m]).filter(([, v]) => typeof v === 'string'))), relief: natural[m].relief, reliefOpacity: natural[m].reliefOpacity, hillshade: natural[m].hillshade, farm: natural[m].farm, grass: natural[m].grass, wood: natural[m].wood, urban: natural[m].urban, forestLand: natural[m].forestLand },
  levels: levels[m], bands: bands[m],
}]));
if (process.argv.includes('--write')) {
  writeFileSync(new URL('../src/ui/tokens.dtcg.json', import.meta.url), JSON.stringify(dtcg, null, 2) + '\n');   // W3C Design Tokens format for the chrome; map and level tables are plain arrays for the map code
  writeFileSync(new URL('../src/ui/palette.generated.css', import.meta.url), css); console.log('written');
} else console.log('palette ok');
