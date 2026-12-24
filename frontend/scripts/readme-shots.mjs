// Screenshots for the READMEs and the project report: the real pages, filled with the archived 2025 forecasts and fires that ship with the backend. Nothing is made up, and no backend is needed.
// Run from frontend/ with `npm run dev -- --host 127.0.0.1` in another terminal:  node scripts/readme-shots.mjs OUT_DIR   (BROWSER=msedge uses an installed browser instead of Playwright's own)
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';

const OUT = process.argv[2]; if (!OUT) throw new Error('give an output folder');
mkdirSync(OUT, { recursive: true });
const read = p => JSON.parse(readFileSync(new URL(`../../backend/app/${p}`, import.meta.url), 'utf8'));
const RUN = 'fire_spread_data/replay-outlook-20250304T1941';
const index = read('area_forecast_data/index.json'), dates = index.dates.map(d => d.date), events = { ...read(`${RUN}/events.json`), skill: read(`${RUN}/skill.json`) };
const day = d => ({ ...read(`area_forecast_data/${d}.json`), scope: 'all' });

function answer(path) {
  let m;
  if (path === 'area-forecast/dates') return { dates, latest: dates.at(-1), mode: 'replay' };
  if (path === 'area-forecast/archive/dates') return { dates, latest: dates.at(-1), mode: 'replay', typical: index.typical, scenes: index.scenes };
  if ((m = path.match(/^area-forecast\/(?:archive\/)?(\d{4}-\d\d-\d\d)$/))) return day(m[1]);
  if (path === 'fire-spread/runs/latest') return events;
  if ((m = path.match(/^fire-spread\/[^/]+\/([^/]+)\/(.+)$/))) {
    const [a, b, c] = m[2].split('/');
    return read(`${RUN}/${m[1]}_${a === 'layer' ? `${b}_${c}h` : a === 'pixels' ? 'pixels' : a === 'burned' ? `burned_${b}h` : a === 'overlay' ? 'overlay' : `${a}h`}.${a === 'overlay' ? 'json' : 'geojson'}`);
  }
  if (path === 'incidents') return [];
  if (path === 'inbox') return { items: [], unread: 0 };
  return { items: [] };
}

const browser = await chromium.launch({ channel: process.env.BROWSER, args: ['--use-angle=metal', '--enable-gpu'] });
async function open(url, { role = 'control_room_operator', name = 'Control room', size = [1440, 900], theme = 'day', view = '2d' } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1.5, colorScheme: theme === 'night' ? 'dark' : 'light' });
  const page = await context.newPage();
  await page.addInitScript(({ role, name, theme, view }) => {
    localStorage.setItem('resq_token', 'local-screenshot'); localStorage.setItem('resq_user', JSON.stringify({ id: 1, name, email: 'local@example.test', role }));
    localStorage.setItem('tw_theme', theme); localStorage.setItem('tw_view', view);
  }, { role, name, theme, view });
  await page.route('**/api/**', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(answer(new URL(r.request().url()).pathname.replace('/api/', ''))) }));
  await page.goto(`http://127.0.0.1:5173${url}`);
  await page.waitForTimeout(2500);
  return page;
}
const save = async (page, file) => { await page.waitForTimeout(4500); await page.screenshot({ path: `${OUT}/${file}.png` }); await page.context().close(); console.log(file); };
async function scene(label, options) {
  const page = await open('/ops/forecast', options);
  await page.getByRole('button', { name: 'Past examples', exact: true }).click();
  await page.getByRole('dialog', { name: 'Past examples' }).getByRole('button', { name: label }).click();
  return page;
}
async function fire(i, burned, options) {
  const page = await open('/ops/outlook', { role: 'incident_commander', ...options });
  if (i) await page.getByRole('combobox', { name: 'Fire' }).selectOption({ index: i });
  await page.waitForTimeout(1500);
  if (burned) await page.locator('#insp').getByRole('button', { name: 'What burned, 48 h after' }).click();
  return page;
}

const jobs = {
  'forecast-odisha': () => scene(/Odisha/),
  'forecast-area': async () => { const p = await scene(/Karnataka/); await p.waitForTimeout(1500); await p.locator('#insp .rows .row').first().click(); return p; },
  'forecast-chhattisgarh-night': () => scene(/Chhattisgarh/, { theme: 'night' }),
  'forecast-assam-3d': () => scene(/Assam/, { view: '3d' }),
  'spread-andhra': () => fire(1, false),
  'spread-telangana-burned': () => fire(2, true),
  'spread-odisha-miss': () => fire(3, true),
  'spread-karnataka-night': () => fire(0, true, { theme: 'night' }),
  'report-forecast': () => scene(/Tamil/),
  'report-area': async () => { const p = await scene(/Tamil/); await p.waitForTimeout(1500); await p.locator('#insp .rows .row').first().click(); return p; },
  'report-spread': () => fire(0, true),
  'phone-forecast': async () => { const p = await open('/field/forecast', { role: 'range_officer', name: 'Ranger', size: [390, 844] }); await p.getByRole('button', { name: 'Open a past example' }).click(); await p.getByRole('button', { name: /Telangana|Odisha/ }).first().click(); return p; },
  'phone-spread': () => fire(1, false, { size: [390, 844] }),
};
const only = process.argv.slice(3);
for (const [file, job] of Object.entries(jobs)) if (!only.length || only.includes(file)) try { await save(await job(), file); } catch (e) { console.error(file, String(e).slice(0, 300)); process.exitCode = 1; }
await browser.close();
