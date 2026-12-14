import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { json, signedInAs } from './helpers';

const now = Date.now();
const incident = (over: object = {}) => ({ id: 21, source: 'citizen', size: 'unknown', notes: 'Smoke over the ridge', status: 'verified', close_reason: null, state: 'OD', latitude: 20.3, longitude: 85.8, observed_at: new Date(now - 3_600_000).toISOString(), created_at: new Date(now - 3_600_000).toISOString(), updated_at: new Date(now).toISOString(), ...over });
const freshness = { source: 'nasa-firms', fetched_at: new Date(now).toISOString(), age_seconds: 600, stale: null };

test.describe('Control Room map', () => {
  test.beforeEach(async ({ page }) => {
    await signedInAs(page, 'incident_commander', 'Lead Rao');
    await page.route('**/api/ops/settings', route => route.fulfill(json({ corroboration: null, exposure_radii_km: null, scenario_enabled: false })));
    await page.route('**/api/community/list', route => route.fulfill(json({ items: [] })));
    await page.route('**/api/inbox**', route => route.fulfill(json({ items: [] })));
    await page.route('**/api/area-forecast/archive/dates', route => route.fulfill(json({ dates: [], latest: null, mode: 'live' })));
    await page.route('**/api/risk/status', route => route.fulfill(json({ max_age_hours: 48, runs: {} })));
    await page.route('**/api/incidents', route => route.fulfill(json([incident(), incident({ id: 22, status: 'reported', latitude: 20.5, longitude: 85.9 }), incident({ id: 23, status: 'closed' }), incident({ id: 24, created_at: new Date(now - 30 * 3_600_000).toISOString(), latitude: 20.1, longitude: 85.5 })])));
    await page.route('**/api/incidents/**', route => route.fulfill(json({ ...incident(), images: [] })));
    await page.route('**/api/stations**', route => route.fulfill(json({ label: 'test', items: [] })));
    await page.route('**/api/hotspots**', route => route.fulfill(json({ items: [{ id: 1, satellite: 'VIIRS_SNPP_NRT', acq_datetime: new Date(now - 600_000).toISOString(), latitude: 20.31, longitude: 85.81, frp: 4, age_minutes: 10 }], freshness, label: 'x' })));
    await page.route('**/api/weather/context**', route => route.fulfill(json({ wind_speed_ms: 4.5, wind_dir_deg: 225, valid_time: new Date(now).toISOString(), freshness: { source: 'open-meteo', fetched_at: new Date(now).toISOString(), age_seconds: 120, stale: null } })));
    await page.route('**/api/weather/wind-grid**', route => route.fulfill(json({ lats: [5, 38], lons: [66, 100], u: [[1, 1], [1, 1]], v: [[1, 1], [1, 1]], valid_time: new Date(now).toISOString() })));
    await page.route('**/api/bearings**', route => route.fulfill(json({ label: 'test', wedges: [], areas: [] })));
    await page.route('**/api/notices**', route => route.fulfill(json({ items: [] })));
  });

  test('map controls stay clear of map zoom buttons', async ({ page }) => {
    await page.goto('/ops/map');
    await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await expect(page.locator('#control-room-sidebar')).toBeHidden();
    const overlapsZoom = await page.evaluate(() => {
      const controls = document.querySelector('[aria-label="Map controls"]')!.getBoundingClientRect();
      const zoom = document.querySelector('.maplibregl-ctrl-top-right')!.getBoundingClientRect();
      return controls.left < zoom.right && controls.right > zoom.left && controls.top < zoom.bottom && controls.bottom > zoom.top;
    });
    expect(overlapsZoom).toBe(false);
  });

  test('opening navigation keeps map overlays out of the drawer and Events rail', async ({ page }) => {
    await page.goto('/ops/map');
    await page.getByRole('button', { name: 'Open menu' }).click();
    const bounds = await page.evaluate(() => {
      const drawer = document.querySelector('#control-room-sidebar')!.getBoundingClientRect();
      const controls = document.querySelector('[aria-label="Map controls"]')!.getBoundingClientRect();
      const events = document.querySelector('[aria-label="Events"]')!.getBoundingClientRect();
      const imagery = document.querySelector('[data-testid="ops-imagery-control"]')!.getBoundingClientRect();
      return { drawerRight: drawer.right, controlsLeft: controls.left, controlsRight: controls.right, eventsLeft: events.left, imageryLeft: imagery.left };
    });
    expect(bounds.controlsLeft).toBeGreaterThanOrEqual(bounds.drawerRight);
    expect(bounds.controlsRight).toBeLessThanOrEqual(bounds.eventsLeft);
    expect(bounds.imageryLeft).toBeGreaterThanOrEqual(bounds.drawerRight);
    await page.getByRole('button', { name: 'Close menu' }).click();
    await expect(page.locator('#control-room-sidebar')).toBeHidden();
  });

  test('archive map shows observed fire detections only and hides forecast overlays', async ({ page }) => {
    const area = (id: number, level: string, fire: boolean) => ({ id, name: `near A${id}`, state: 'OD', lat: 20.25, lon: 85.75 + (id - 40171) * 0.5, bbox: [85.5 + (id - 40171) * 0.5, 20, 86 + (id - 40171) * 0.5, 20.5], cells: 10, chance: 0.5, expected_fires: 1, usual_fires: 1, usual_chance: 0.3, level, reliable: true, fire_detected: fire });
    const day = { date: '2025-03-18', mode: 'replay', issued_at: '2025-03-17T05:00:00+00:00', levels: [], actions: [], label: '', model: {}, week_of_year: 12, areas: [area(40171, 'extreme', true), area(40172, 'none', true)]   /* ids are 0.5-degree blocks: floor(lat/0.5)*1000 + floor(lon/0.5) */, summary: { none: 1, moderate: 0, high: 0, extreme: 1 }, areas_scored: 2, scope: 'all', note: '',
      outcome: { areas_with_fire: 2, in_high_or_extreme: 1, areas_rated_high_or_extreme: 1, of_those_with_fire: 1 }, fire_cells: [[20.25, 85.75, 1.0], [20.35, 85.75, 0.55], [20.25, 86.25, 0.3]] };
    await page.route('**/api/area-forecast/archive/dates', route => route.fulfill(json({ dates: ['2025-03-18'], latest: '2025-03-18', mode: 'replay' })));
    await page.route('**/api/area-forecast/archive/2025-03-18', route => route.fulfill(json(day)));
    await page.goto('/ops/map');
    await page.getByRole('button', { name: 'Demo (archive)' }).click();
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await expect(map).toHaveAttribute('data-points', '3');
    await expect(map).toHaveAttribute('data-polygons', '0');
    await expect(map).toHaveAttribute('data-risk-cells', '0');
    await expect(page.getByRole('region', { name: 'Map controls' }).getByText(/Forecast/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await expect(map).not.toHaveAttribute('data-points', '3');
  });

  test('archive scenes filter observed fire detections by state and day', async ({ page }) => {
    const area = (id: number, level: string, fire: boolean) => ({ id, name: `near A${id}`, state: 'OD', lat: 20.25, lon: 85.75 + (id - 40171) * 0.5, bbox: [85.5 + (id - 40171) * 0.5, 20, 86 + (id - 40171) * 0.5, 20.5], cells: 10, chance: 0.5, expected_fires: 1, usual_fires: 1, usual_chance: 0.3, level, reliable: true, fire_detected: fire });
    const day = { date: '2025-03-18', mode: 'replay', issued_at: '2025-03-17T05:00:00+00:00', levels: [], actions: [], label: '', model: {}, week_of_year: 12, areas: [area(40171, 'extreme', true), area(40172, 'none', true)]   /* ids are 0.5-degree blocks: floor(lat/0.5)*1000 + floor(lon/0.5) */, summary: { none: 1, moderate: 0, high: 0, extreme: 1 }, areas_scored: 2, scope: 'all', note: '',
      outcome: { areas_with_fire: 2, in_high_or_extreme: 1, areas_rated_high_or_extreme: 1, of_those_with_fire: 1 }, fire_cells: [[20.25, 85.75, 1.0], [20.35, 85.75, 0.55], [20.25, 86.25, 0.3]] };
    await page.route('**/api/area-forecast/archive/dates', route => route.fulfill(json({ dates: ['2025-03-18'], latest: '2025-03-18', mode: 'replay', scenes: [{ id: 's1', date: '2025-03-18', state: 'OD', label: 'Odisha · 18 Mar 2025', rated: 1, fire: 2, hit: 1, missed: 1, false_alarms: 0 }, { id: 's2', date: '2025-03-18', state: 'AS', label: 'Assam · 18 Mar 2025', rated: 0, fire: 0, hit: 0, missed: 0, false_alarms: 0 }] })));
    await page.route('**/api/area-forecast/archive/2025-03-18', route => route.fulfill(json(day)));
    await page.goto('/ops/map');
    await page.getByRole('button', { name: 'Demo (archive)' }).click();
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await expect(map).toHaveAttribute('data-points', '3');
    await page.getByLabel('State').selectOption('');                           // the state filter on its own: all states of the day
    await expect(page.getByLabel('Scene')).toHaveValue('');
    await page.getByLabel('State').selectOption('OD');                         // back to a state that is a scene: the scene is selected again
    await expect(page.getByLabel('Scene')).toHaveValue('s1');
    await page.getByLabel('Scene').selectOption('s2');                         // Assam: no area of the fixture is in it, so nothing is drawn
    await expect(map).toHaveAttribute('data-points', '0');
    await page.getByLabel('Scene').selectOption('');                           // the whole country again
    await expect(map).toHaveAttribute('data-points', '3');
  });

  test('active fires and India alerts are listed, filtered, and open a card with satellite dates', async ({ page }) => {
    const iso = new Date(now - 3_600_000).toISOString();
    await page.route('**/api/fires?**', route => route.fulfill(json({ generated_at: iso, window_h: 96, counts: {}, items: [{ id: 'abcdef0123', lat: 21.2, lon: 81.6, bbox: [81.6, 21.2, 81.61, 21.21], first_seen: iso, last_seen: iso, age_h: 1, n_det: 4, n_passes: 2, area_km2: 1.2, frp_sum: 10, status: 'growing', kind: 'likely', grew_toward: null, grew_deg: null, passes: [], places: [], nearest: { name: 'Testpur', kind: 'village', lat: 21.2, lon: 81.6, km: 1, bearing: 'N', on_side: false }, multi: true, tasked: false, attention: 5 }] })));
    await page.route('**/api/ops/events/news', route => route.fulfill(json({ partial: false, items: [{ id: 'DR1', type: 'drought', title: 'Drought in India', level: 'Orange', started: '2026-06-21', updated: iso, lat: 17.4, lon: 76.7, url: 'https://www.gdacs.org/report.aspx?eventid=1' }] })));
    await page.route('**/api/ops/events/scenes**', route => route.fulfill(json({ items: [{ date: '2026-12-11', cloud: 90 }, { date: '2026-12-08', cloud: 6 }] })));
    await page.route('https://gibs.earthdata.nasa.gov/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="416"/>' }));
    await page.goto('/ops/map');
    const rail = page.getByRole('complementary', { name: 'Events' });
    await rail.getByRole('button', { name: 'News', exact: true }).click();
    await expect(rail.getByRole('listitem')).toHaveCount(1);
    await rail.getByRole('button', { name: /Drought in India/ }).click();
    await expect(rail.getByRole('link', { name: 'Source: GDACS report' })).toBeVisible();
    await expect(rail.getByRole('button', { name: /12-08/ })).toHaveAttribute('aria-pressed', 'true');   // the newest mostly clear day, not the cloudy newest
    await expect(rail.getByRole('img', { name: /2026-12-08/ })).toBeVisible();
    expect((await new AxeBuilder({ page }).include('[data-testid="selected"]').analyze()).violations).toEqual([]);
    await rail.getByRole('button', { name: 'Back to events' }).click();
    // scrolling over a title chip zooms the map, not the page
    const chip = page.locator('[data-map-chip]').first();
    await expect(chip).toBeVisible();
    const zoom = () => page.evaluate(() => (window as any).__twMap.getZoom() as number);
    await page.evaluate(() => (window as any).__twMap.stop());
    const before = await zoom();
    await chip.hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(zoom).toBeLessThan(before - 0.2);
    await rail.getByRole('button', { name: 'Fires', exact: true }).click();
    await rail.getByRole('button', { name: /Fire near Testpur/ }).click();
    await expect(rail.getByRole('link', { name: 'Open the fire' })).toBeVisible();
  });

  test('the satellite chip says what is true: layer off in the Field view, not "not connected"', async ({ page }) => {
    await page.goto('/ops/map');
    await expect(page.getByText(/Satellite · 10 min/)).toBeVisible();
    await page.getByRole('button', { name: 'Field', exact: true }).click();
    await expect(page.getByText('Satellite · layer off')).toBeVisible();
    await expect(page.getByText(/not connected/)).toHaveCount(0);
  });

  test('shows only what belongs: closed incidents and old ones stay off, the window widens on request', async ({ page }) => {
    await page.goto('/ops/map');
    await page.getByRole('button', { name: '24 h' }).click();                 // the default window is Today (since midnight); these fixtures are dated by hours ago
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await expect(map).toHaveAttribute('data-points', '3');            // verified #21, report #22, one satellite signal; not closed #23, not the 30-hour-old #24
    await page.getByRole('button', { name: '72 h' }).click();
    await expect(map).toHaveAttribute('data-points', '4');
    await page.getByRole('button', { name: '6 h' }).click();
    await expect(map).toHaveAttribute('data-points', '3');
  });

  test('manual map position stays fixed when changing the time range', async ({ page }) => {
    await page.goto('/ops/map');
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await page.evaluate(() => (window as any).__twMap.jumpTo({ center: [86.2, 21.1], zoom: 8 }));
    await page.getByRole('button', { name: '72 h' }).click();
    await expect(map).toHaveAttribute('data-points', '4');
    const center = await page.evaluate(() => { const c = (window as any).__twMap.getCenter(); return [c.lng, c.lat]; });
    expect(center[0]).toBeCloseTo(86.2, 3);
    expect(center[1]).toBeCloseTo(21.1, 3);
  });

  test('the legend explains every symbol in words and shapes; wind and source freshness are stated', async ({ page }) => {
    await page.goto('/ops/map');
    await page.locator('aside[aria-label="Events"] details > summary').click();
    const legend = page.getByTestId('legend');
    for (const word of ['Satellite signal', 'Report, not checked', 'Verified', 'Responding', 'Contained']) await expect(legend.getByText(word, { exact: true })).toBeVisible();
    await expect(legend.getByText('Heat seen from space. No person has checked it.')).toBeVisible();
    await expect(page.getByText('Wind 4.5 m/s from 225°')).toBeVisible();
    await expect(page.getByText(/Satellite · 10 min/)).toBeVisible();
    await expect(page.getByText(/Weather · 2 min/)).toBeVisible();
  });

  test('the same items are listed for people who cannot use a map; choosing one opens its panel and link', async ({ page }) => {
    await page.goto('/ops/map');
    await page.getByRole('button', { name: '24 h' }).click();                 // the default window is Today (since midnight); these fixtures are dated by hours ago
    await page.getByRole('button', { name: 'List', exact: true }).click();
    const list = page.getByTestId('map-list');
    await expect(list.locator('ul > li > button')).toHaveCount(3);
    await list.getByRole('button', { name: /#21/ }).click();
    const panel = page.getByTestId('selected');
    await expect(panel.getByText('Smoke over the ridge')).toBeVisible();
    await expect(panel.getByText('20.3000, 85.8000')).toBeVisible();
    await expect(panel.locator('a[href="/ops/incidents/21"]')).toBeVisible();
    await page.getByRole('button', { name: 'Back to events' }).click();
    await expect(page.getByText('Events on map')).toBeVisible();
  });

  test('a satellite signal is described as unconfirmed', async ({ page }) => {
    await page.goto('/ops/map');
    await page.getByRole('button', { name: '24 h' }).click();
    await page.getByRole('button', { name: 'List', exact: true }).click();
    const signal = page.getByTestId('map-list').getByRole('button', { name: /Satellite signal/ });
    await expect(signal).toBeVisible();
    await signal.click();
    await expect(page.getByTestId('selected').getByText('It is not a confirmed fire until staff check it.')).toBeVisible();
  });

  test('station records open a unified detail with their available location metadata', async ({ page }) => {
    const station = { id: 7, node_id: 71, name: 'South ridge lookout', latitude: 20.4, longitude: 85.7, state: 'OD', expected_interval_s: 60, notes: '', status: 'online', age_s: 20, last_heard: new Date(now - 20_000).toISOString(), temp_c: 25, humidity_pct: 40, pm25: 5, pm10: 8, battery_mv: 3800, rssi: -70, snr: 8, hops: 1, pm25_normal: 8, pm25_vs_normal: -3, last_sound: null, heard: null, smoke: 'normal', statement: { key: 'normal', params: {}, tone: 'ok' } };
    await page.route('**/api/stations', route => route.fulfill(json({ label: 'stations', items: [station] })));
    await page.goto('/ops/map');
    await page.getByRole('button', { name: 'List', exact: true }).click();
    const list = page.getByTestId('map-list');
    await list.getByRole('button', { name: /South ridge lookout/ }).click();
    const panel = page.getByTestId('selected');
    await expect(panel.getByText('20.4000, 85.7000')).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Open the station' })).toHaveAttribute('href', '/ops/stations/7');
  });

  test('mobile map opens the Events sheet and keeps the list alternative usable', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ops/map');
    await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await page.getByRole('button', { name: '24 h' }).click();
    await page.getByRole('button', { name: /^Events ·/ }).click();
    await expect(page.locator('aside[aria-label="Events"]')).toBeVisible();
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByTestId('map-list').locator('ul > li > button').first()).toBeVisible();
    await page.getByTestId('map-list').getByRole('button', { name: /#21/ }).click();
    await expect(page.getByTestId('selected').getByText('Smoke over the ridge')).toBeVisible();
  });

  test('records show loading and empty states when the loaded map results are empty', async ({ page }) => {
    await page.route('**/api/incidents', route => route.fulfill(json([])));
    await page.route('**/api/stations**', async route => { await new Promise(resolve => setTimeout(resolve, 2500)); await route.fulfill(json({ label: 'test', items: [] })); });
    await page.route('**/api/hotspots**', route => route.fulfill(json({ items: [], freshness, label: 'x' })));
    await page.goto('/ops/map');
    await expect(page.getByText('Loading map records…')).toBeVisible();
    await page.getByRole('button', { name: '24 h' }).click();
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.getByTestId('map-list').getByText('Loading map records…')).toBeVisible();
    await expect(page.getByTestId('map-list').getByText('Nothing in this view. Try a wider time range or turn on a layer.')).toBeVisible();
  });

  test('when satellite data is unavailable the page says so and still shows incidents', async ({ page }) => {
    await page.route('**/api/hotspots**', route => route.fulfill(json({ detail: 'off' }, 503)));
    await page.goto('/ops/map');
    await page.getByRole('button', { name: '24 h' }).click();                 // the default window is Today (since midnight); these fixtures are dated by hours ago
    await expect(page.getByText('Satellite signals are not available right now.')).toBeVisible();
    await expect(page.getByTestId('map')).toHaveAttribute('data-points', '2', { timeout: 20000 });
  });

  test('map tiles use only the configured satellite basemap provider', async ({ page }) => {
    const foreign = new Set<string>();
    page.on('request', request => { const url = new URL(request.url()); if (!['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol.startsWith('http')) foreign.add(url.hostname); });
    await page.goto('/ops/map');
    await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
    await page.waitForTimeout(1500);
    const configuredHost = await page.evaluate(() => {
      const tiles = (window as any).__twMap.getStyle().sources.satellite?.tiles;   // absent when no VITE_SATELLITE_* is set: the self-hosted basemap is used
      return tiles ? new URL(tiles[0].replace(/\{[^}]+\}/g, '0')).hostname : null;
    });
    expect([...foreign]).toEqual(configuredHost ? [configuredHost] : []);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`no serious accessibility violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/ops/map'); await expect(page.getByTestId('map')).toHaveAttribute('data-ready', 'true', { timeout: 20000 });
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).exclude('.maplibregl-canvas-container').analyze();
      expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
    });
  }
});
