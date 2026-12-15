import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inMode, json, signedInAs, type Mode } from './helpers';

// Ops Map rewritten for the concept A redesign (MAP_PLAN 13). The old chip/preset/list-toggle/legend/imagery tests described controls that no longer exist; their meaning is kept below
// (window, deep link, every item listed, unconfirmed words, offline, source down, legend explains marks). The two pixel snapshots stay removed (software WebGL is flaky); the last block reads the map canvas instead and checks it is not blank.
// Fixed at 12:00 India time today: the Today window starts at midnight, so mock times of 'an hour ago' fell outside it when the suite ran just after midnight.
const ist = new Date(Date.now() + 5.5 * 3_600_000);
const now = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 6, 30);
const iso = (min: number) => new Date(now - min * 60_000).toISOString();
const incident = (o: object = {}) => ({ id: 21, source: 'citizen', size: 'unknown', notes: 'Smoke over the ridge', status: 'verified', close_reason: null, state: 'OD', latitude: 20.3, longitude: 85.8, observed_at: iso(60), created_at: iso(60), updated_at: iso(30), ...o });
const hs = (id: number, g: string | null, min = 30) => ({ id, satellite: 'VIIRS_NOAA20_NRT', acq_datetime: iso(min), latitude: 20.4 + id * 0.01, longitude: 85.9, frp: 3, confidence: 'nominal', forest_state: 'OD', age_minutes: min, quality_group: g, quality_reasons: g === 'known_source' ? ['industrial_near'] : [] });
const DETS = [hs(1, 'likely'), hs(2, 'unconfirmed'), hs(3, 'known_source'), hs(4, 'outside_forest'), hs(5, null)];
const freshness = { source: 'nasa-firms', fetched_at: iso(10), age_seconds: 600, stale: null };
const place = { name: 'Pathara', kind: 'village', lat: 20.5, lon: 85.7, km: 1.3, bearing: 'S', on_side: true };
const fire = { id: 'abc0123456', lat: 20.5, lon: 85.7, bbox: [85.69, 20.49, 85.71, 20.51], first_seen: iso(600), last_seen: iso(40), age_h: 3, n_det: 9, n_passes: 3, area_km2: 3.1, frp_sum: 40, status: 'growing', kind: 'likely', grew_toward: 'SE', grew_deg: 135, passes: [], places: [place], nearest: place, multi: true, tasked: false, attention: 60 };
const station = { id: 5, node_id: 5, name: 'Ridge 5', latitude: 20.2, longitude: 85.6, state: 'OD', expected_interval_s: 600, notes: '', status: 'online', age_s: 60, last_heard: iso(1), temp_c: 30, humidity_pct: 40, pm25: 10, pm10: 12, battery_mv: 4000, rssi: -90, snr: 5, hops: 1, pm25_normal: 10, pm25_vs_normal: 1, last_sound: null, heard: null, statement: { key: 'chainsaw', params: { n: 3 }, tone: 'check' } };   // a station to check is listed first; normal ones collapse into "N more reporting normally"
const news = { id: 'g1', type: 'flood', title: 'Flood in Assam', level: 'Orange', started: '2026-12-10', updated: iso(120), lat: 26.2, lon: 91.7, url: 'https://example.test/g1' };

async function setup(page: Page, o: { dets?: unknown[]; detsStatus?: number } = {}) {
  await page.clock.setFixedTime(now);
  await signedInAs(page, 'incident_commander', 'Lead Rao');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/ops/settings', r => r.fulfill(json({ corroboration: null, exposure_radii_km: null, scenario_enabled: false })));
  await page.route('**/api/community/list', r => r.fulfill(json({ items: [] })));
  await page.route('**/api/area-forecast/archive/dates', r => r.fulfill(json({ dates: [], latest: null, mode: 'live' })));
  await page.route('**/api/incidents', r => r.fulfill(json([incident(), incident({ id: 22, status: 'reported', latitude: 20.5, longitude: 85.9, source: 'citizen' }), incident({ id: 23, status: 'closed' }), incident({ id: 24, created_at: iso(30 * 60), observed_at: iso(30 * 60) })])));
  await page.route('**/api/stations**', r => r.fulfill(json({ label: 't', items: [station] })));
  await page.route('**/api/hotspots**', r => o.detsStatus ? r.fulfill(json({ detail: 'x' }, o.detsStatus)) : r.fulfill(json({ items: o.dets ?? DETS, freshness, label: 'x' })));
  await page.route(/\/api\/fires(\?.*)?$/, r => r.fulfill(json({ generated_at: iso(1), window_h: 96, counts: { active: 1, growing: 1, near_village: 1, no_task: 1, single: 0 }, items: [fire] })));
  await page.route('**/api/ops/events/news', r => r.fulfill(json({ items: [news], partial: false })));
  await page.route('**/api/weather/context**', r => r.fulfill(json({ wind_speed_ms: 4.5, wind_dir_deg: 225, valid_time: iso(0), freshness: { source: 'om', fetched_at: iso(2), age_seconds: 120, stale: null } })));
  await page.route('**/api/weather/wind-grid**', r => r.fulfill(json({ lats: [5, 38], lons: [66, 100], u: [[1, 1], [1, 1]], v: [[1, 1], [1, 1]], valid_time: iso(0) })));
  await page.route('**/api/bearings**', r => r.fulfill(json({ label: 't', wedges: [], areas: [] })));
  await page.route('**/api/notices**', r => r.fulfill(json({ items: [] })));
  await page.route('**/api/ops/events/scenes**', r => r.fulfill(json({ items: [{ date: '2026-12-12', cloud: 5 }] })));
}
const insp = (p: Page) => p.locator('#insp');

test.describe('Ops Map', () => {
  test('lists every kind in its group, every detection listed, and says not confirmed', async ({ page }) => {
    await setup(page); await page.goto('/ops/map');
    await expect(insp(page).getByRole('heading', { level: 2, name: 'Events' })).toBeVisible();
    for (const h of ['Incidents', 'Fires from satellite · not confirmed', 'Satellite detections · not confirmed', 'Stations · illustrative', 'Outside alerts · context only']) await expect(insp(page).locator('h3', { hasText: h })).toBeVisible();
    await expect(insp(page).locator('.rows').nth(2).locator('.row')).toHaveCount(DETS.length);      // known-source and outside-forest detections are listed too (O2)
    await expect(insp(page).locator('.row', { hasText: 'Incident 22' })).toContainText('not confirmed');
    await expect(insp(page).getByText('Incident 23')).toHaveCount(0);                                // closed incidents stay out; the old one is outside Today
    await expect(page.getByTestId('map')).toHaveAttribute('data-points', String(DETS.length));         // every detection is drawn as a mark
    await expect(page.locator('[data-kind="incident"]')).toHaveCount(2);
    await expect(page.locator('[data-kind="fire"]')).toHaveAttribute('aria-label', /not confirmed/);
    for (const l of await page.locator('.flag.unc').all()) await expect(l).toHaveAttribute('aria-label', /not confirmed/);
  });

  test('a link opens the event; the fire reading has pass rows, no GIBS request before Show picture, and Copy link works', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await setup(page); const gibs: string[] = []; await page.route('https://gibs.earthdata.nasa.gov/**', r => { gibs.push(r.request().url()); return r.abort(); });
    await page.goto('/ops/map?event=fabc0123456');
    await expect(insp(page).locator('.ttl')).toContainText('Fire near Pathara');
    await expect(insp(page).locator('.stat')).toContainText('not confirmed');
    await expect(insp(page).locator('.passes button')).toHaveCount(1);
    await expect(insp(page)).toContainText('No spread outlook is made for a fire that is burning now');
    expect(gibs).toHaveLength(0);
    await insp(page).getByRole('button', { name: 'Show picture' }).click();
    await expect(insp(page)).toContainText('sends this place to NASA GIBS');
    await expect.poll(() => gibs.length).toBeGreaterThan(0);
    await insp(page).getByRole('button', { name: 'Copy link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('event=fabc0123456');
    await expect(insp(page).getByRole('link', { name: 'Open fire' })).toHaveAttribute('href', '/ops/fires/abc0123456');
  });

  test('station reading opens the station; outside alert has a source link and no ground section; Escape goes back to the row', async ({ page }) => {
    await setup(page); await page.goto('/ops/map');
    await insp(page).locator('.row', { hasText: 'Ridge 5' }).click();
    await expect(insp(page).getByRole('link', { name: 'Open station' })).toHaveAttribute('href', '/ops/stations/5');
    await expect(insp(page)).toContainText('illustrative');
    await page.keyboard.press('Escape');
    await expect(insp(page).locator('.ttl')).toHaveText('Events');
    await expect(insp(page).locator('.row', { hasText: 'Ridge 5' })).toBeFocused();
    await insp(page).locator('.row', { hasText: 'Flood in Assam' }).click();
    await expect(insp(page).getByRole('link', { name: 'Open source (GDACS)' })).toHaveAttribute('href', 'https://example.test/g1');
    await expect(page.locator('.prof-h')).toContainText('No ground section for an outside alert');
  });

  test('the window seg and the Events toggle: Today is the default, Events closes the reading and gives its width to the map', async ({ page }) => {
    await setup(page); await page.goto('/ops/map');
    const seg = page.getByRole('group', { name: 'Time window' });
    await expect(seg.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
    await seg.getByRole('button', { name: '3 days' }).click();
    await expect(insp(page).locator('.row', { hasText: 'Incident 21' })).toBeVisible();
    const toggle = page.getByRole('button', { name: /^Events/ });
    await expect(toggle).toHaveAttribute('aria-controls', 'insp'); await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click(); await expect(toggle).toHaveAttribute('aria-pressed', 'false'); await expect(insp(page)).toHaveCount(0);
  });

  test('ArrowDown moves between rows of different groups', async ({ page }) => {
    await setup(page); await page.goto('/ops/map');
    const rows = insp(page).locator('.row'); await rows.first().focus();
    const n = await rows.count();
    for (let i = 1; i < n; i++) await page.keyboard.press('ArrowDown');
    await expect(rows.nth(n - 1)).toBeFocused();
  });

  test('satellite not loaded: the chip says so, the note offers Retry, incidents are still listed; layer off says "layer off"', async ({ page }) => {
    await setup(page, { detsStatus: 500 }); await page.goto('/ops/map');
    await expect(page.locator('.chip.down')).toContainText('Satellite not loaded');
    await expect(insp(page)).toContainText('Satellite detections did not load');
    await expect(insp(page).locator('.row', { hasText: 'Incident 21' })).toBeVisible();
    await page.locator('.mtools button[aria-controls="layersPop"]').click();
    await page.getByLabel(/Satellite detections/).uncheck();
    await expect(page.locator('.chips .chip', { hasText: 'Satellite' })).toContainText('layer off');
  });

  test('empty window: both Widen buttons and the "does not mean there is no fire" sentence; offline shows the banner', async ({ page, context }) => {
    await setup(page, { dets: [] }); await page.route('**/api/incidents', r => r.fulfill(json([]))); await page.route(/\/api\/fires(\?.*)?$/, r => r.fulfill(json({ generated_at: iso(1), window_h: 96, counts: { active: 0, growing: 0, near_village: 0, no_task: 0, single: 0 }, items: [] })));
    await page.route('**/api/ops/events/news', r => r.fulfill(json({ items: [], partial: false }))); await page.route('**/api/stations**', r => r.fulfill(json({ label: 't', items: [] })));
    await page.goto('/ops/map');
    await expect(insp(page).getByRole('button', { name: 'Widen to 24 h' })).toBeVisible(); await expect(insp(page).getByRole('button', { name: 'Widen to 3 days' })).toBeVisible();
    await expect(insp(page)).toContainText('does not mean there is no fire');
    await context.setOffline(true);
    await expect(page.getByRole('status').filter({ hasText: /^.*Offline\. Showing what was saved/ })).toBeVisible();
  });

  test('no request leaves the site origin before a click, and no score, fire power or percentage is shown', async ({ page }) => {
    const outside: string[] = []; await setup(page);
    page.on('request', r => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http')) outside.push(r.url()); });
    await page.goto('/ops/map'); await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await insp(page).locator('.row', { hasText: 'Detection' }).first().click();
    const text = await page.evaluate(() => document.body.innerText.replace(/\d+% cloud/g, ''));
    expect(text).not.toMatch(/\d+\s?%/); expect(text.toLowerCase()).not.toMatch(/\bscore\b|\bfrp\b|fire power/);
    expect(outside).toEqual([]);
  });

  test('the Layers popover lists the Ops layers and wind is off by default; the map key explains the marks in words', async ({ page }) => {
    await setup(page); await page.goto('/ops/map');
    const key = page.getByTestId('map-key');
    await expect(key).toBeVisible(); await expect(key).toContainText('Detection, likely group'); await expect(key).toContainText('Known source or outside forest'); await expect(key).toContainText('illustrative');
    await page.locator('.mtools button[aria-controls="layersPop"]').click();
    for (const l of ['Incidents', 'Fires from satellite', 'Satellite detections', 'Where reports point', 'Stations', 'Outside alerts', 'Wind', 'Notice areas']) await expect(page.locator('#layersPop')).toContainText(l);
    await expect(page.locator('#layersPop')).toContainText('No satellite photo base map');
    await expect(page.getByLabel('Wind', { exact: true })).not.toBeChecked();
    await page.locator('#layersPop').getByLabel('Incidents', { exact: true }).uncheck(); await page.locator('#layersPop').getByLabel('Where reports point').uncheck();
    await expect(key).not.toContainText('Incident, reported'); await expect(key).not.toContainText('Incident, a person has it');
  });

  test('phone: the Map is on the tab bar, the events sheet peeks and opens, and the key is visible', async ({ page }) => {
    await setup(page); await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/ops/map');
    await expect(page.getByRole('navigation').getByRole('link', { name: /Map/ }).first()).toBeVisible();
    const handle = insp(page).locator('.handle'); await expect(handle).toHaveAttribute('aria-expanded', 'false');
    await handle.click(); await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('map-key')).toBeVisible();
  });

  for (const mode of ['day', 'night', 'sun'] as Mode[]) for (const vp of [[1440, 900], [390, 844]]) {
    test(`axe: no serious violations (${mode}, ${vp[0]}px, list and fire reading)`, async ({ page }) => {
      await inMode(page, mode); await setup(page); await page.setViewportSize({ width: vp[0], height: vp[1] });
      for (const url of ['/ops/map', '/ops/map?event=fabc0123456']) {
        await page.goto(url); await expect(insp(page).locator('.ttl')).toBeVisible();
        const r = await new AxeBuilder({ page }).disableRules(['region']).analyze();
        expect(r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 90)}`), url).toEqual([]);
      }
    });
  }
});

test.describe('Every map screen shows a legend (the new maps have no legend-free screen)', () => {
  test('Ops Map, Fires, Fires detections, Around me, Forecast and Spread outlook each show the map key, on desk and phone', async ({ page }) => {
    await setup(page);
    await page.route('**/api/ranger/assignments', r => r.fulfill(json({ items: [] })));
    await page.route('**/api/area-forecast/dates', r => r.fulfill(json({ dates: [], latest: null, mode: 'live' })));
    await page.route('**/api/area-forecast/**', r => r.fulfill(json({ detail: 'none' }, 404)));
    // the Spread outlook draws its key once a run has loaded (the shipped replay run, as outlook.spec.ts serves it)
    const RUN = '../backend/app/fire_spread_data/replay-outlook-20250304T1941'; const rf = (n: string) => JSON.parse(readFileSync(`${RUN}/${n}`, 'utf8'));
    await page.route('**/api/fire-spread/**', r => { const p = r.request().url().split('/api/fire-spread/')[1].split('/'); if (p.join('/') === 'runs/latest') return r.fulfill(json({ ...rf('events.json'), skill: rf('skill.json') })); const [, ev, a, b] = p;
      try { return r.fulfill(json(a === 'layer' ? rf(`${ev}_${b}_${p[4]}h.geojson`) : a === 'pixels' ? rf(`${ev}_pixels.geojson`) : a === 'burned' ? rf(`${ev}_burned_${b}h.geojson`) : rf(`${ev}_${a}h.geojson`))); } catch { return r.fulfill(json({ type: 'FeatureCollection', features: [] })); } });
    for (const vp of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width: vp[0], height: vp[1] });
      for (const url of ['/ops/map', '/ops/fires', '/ops/fires?show=detections', '/ops/forecast', '/ops/outlook']) {
        await page.goto(url);
        const key = page.getByTestId('map-key');
        await expect(key, `${url} at ${vp[0]}`).toBeVisible({ timeout: 20000 });
        await expect(key.locator('> button'), url).toBeVisible();
      }
    }
    // Around me is the range officer's screen: sign in as one for the last part.
    await page.addInitScript(() => localStorage.setItem('resq_user', JSON.stringify({ id: 8, name: 'Ranger', email: 'r@example.test', role: 'range_officer' })));
    for (const vp of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width: vp[0], height: vp[1] }); await page.goto('/field/tasks');
      await expect(page.getByTestId('map-key'), `/field/tasks at ${vp[0]}`).toBeVisible({ timeout: 20000 });
    }
  });
});

// Replaces the removed pixel snapshots: no image is compared, only that the canvas was drawn (not one flat colour) in every light mode. Kind: browser integration (software WebGL).
for (const mode of ['day', 'night', 'sun'] as Mode[]) {
  test(`the 2D map canvas is drawn, not blank (${mode})`, async ({ page }) => {
    await inMode(page, mode);
    await setup(page); await page.goto('/ops/map');
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
    await page.waitForFunction(() => { const m = (window as unknown as { __twMap?: { loaded(): boolean } }).__twMap; return !!m && m.loaded(); }, null, { timeout: 20_000 });
    // Read inside a render event: the drawing buffer is only valid there (preserveDrawingBuffer stays off in the product).
    const colours = await page.evaluate(() => new Promise<number>(resolve => {
      const m = (window as unknown as { __twMap: { once(e: string, f: () => void): void; triggerRepaint(): void; getCanvas(): HTMLCanvasElement } }).__twMap;
      m.once('render', () => {
        const c = m.getCanvas(), t = document.createElement('canvas'); t.width = c.width; t.height = c.height;
        const x = t.getContext('2d')!; x.drawImage(c, 0, 0);
        const seen = new Set<string>();
        for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) seen.add(Array.from(x.getImageData(Math.floor(c.width * i / 12), Math.floor(c.height * j / 12), 1, 1).data).map(v => v >> 3).join(','));
        resolve(seen.size);
      });
      m.triggerRepaint();
    }));
    expect(colours).toBeGreaterThan(3);
  });
}
