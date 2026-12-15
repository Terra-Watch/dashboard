import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inMode, json, mockCommunities, signedInAs, type Mode } from './helpers';

// Phase 8: the Stations screen (BUILD_SPEC 2.22). Lookout stations are illustrative: none is deployed. A station alert is a check for a person, not a confirmed event.
const st = (o: object) => ({ id: 1, node_id: 1, name: 'Ridge 1', latitude: 20.3, longitude: 85.8, state: 'OD', expected_interval_s: 600, notes: '', status: 'online', age_s: 30, last_heard: new Date().toISOString(),
  temp_c: 30, humidity_pct: 40, pm25: 10, pm10: 15, battery_mv: 3900, rssi: -90, snr: 5, hops: 1, pm25_normal: 10, pm25_vs_normal: 1, last_sound: null, heard: null, statement: { key: 'normal', params: {}, tone: 'ok' }, ...o });
const items = [
  st({}),
  st({ id: 2, node_id: 2, name: 'Valley 2', latitude: 20.4, longitude: 85.9, pm25: 40, pm25_vs_normal: 4, statement: { key: 'smoke_rising', params: { minutes: 30 }, tone: 'check' } }),
  st({ id: 3, node_id: 3, name: 'Gap 3', latitude: 20.35, longitude: 86.0, status: 'offline', age_s: 9000, battery_mv: 3300, statement: { key: 'silent', params: { age_s: 9000 }, tone: 'gap' } }),
  st({ id: 4, node_id: 4, name: 'Haze 4', latitude: 20.2, longitude: 85.7, statement: { key: 'smoke_up', params: {}, tone: 'watch' } }),   // a watch is not a check: it reads under Normal
];
const detail = (id: number) => ({ label: '', station: items.find(s => s.id === id), hours: 24, series: [], sounds: [] });

async function mock(page: Page) {
  await mockCommunities(page);
  await page.route('**/api/ops/settings', route => route.fulfill(json({ corroboration: { radius_km: 2, window_minutes: 40 }, exposure_radii_km: null, scenario_enabled: false })));
  await page.route('**/api/stations', route => route.fulfill(json({ label: '', items })));
  await page.route(/\/api\/stations\/(\d+)\?/, route => route.fulfill(json(detail(Number(/stations\/(\d+)/.exec(route.request().url())![1])))));
  await page.route('**/api/stations/*/nearby', route => route.fulfill(json({ hotspots: { count: 0, items: [] }, incidents: { count: 0, items: [] }, stations: { count: 0, items: [] } })));
  await page.route('**/api/stations/unknown', route => route.fulfill(json({ items: [{ node_id: 9, first_heard: '2026-11-10T10:00:00Z', last_heard: '2026-11-10T11:00:00Z', heard: 3, reported_lat: null, reported_lon: null }] })));
}
const rows = (page: Page) => page.locator('#insp .rows .row');

test.describe('Stations (control room, desk)', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }); await signedInAs(page, 'incident_commander', 'Lead Rao'); await mock(page); });

  test('groups: Needs a check, Silent, Normal, with the illustrative wording and the advisory', async ({ page }) => {
    await page.goto('/ops/stations');
    await expect(page.locator('#insp .eye')).toHaveText('Illustrative · none is deployed');
    await expect(page.locator('#insp h2.ttl')).toHaveText('Lookout stations');
    await expect(page.locator('#insp .peek')).toHaveText('1 to check · 1 silent · 2 normal');
    await expect(page.locator('#insp .blk.list h3')).toHaveText(['Needs a check', 'Silent', 'Normal']);
    await expect(rows(page)).toHaveText([/Valley 2/, /Gap 3/, /Haze 4/, /Ridge 1/].map(r => r) as never);
    await expect(rows(page).first()).toContainText('Smoky air, rising 30 min');
    await expect(rows(page).nth(1)).toContainText('Silent for 3 h');
    await expect(rows(page).nth(1)).toContainText('since');
    await expect(page.locator('#insp .adv')).toContainText('not proof of which station sent it');
    await expect(page.locator('#legend')).toContainText('Stations · illustrative');
  });

  test('the rail badge counts the check tone only: silent and watch stations do not count', async ({ page }) => {
    await page.goto('/ops/stations');
    const badge = page.locator('#nav a', { hasText: 'Stations' }).locator('.ct');
    await expect(badge).toHaveText('1');
    await expect(badge).toHaveClass(/check/);
    await expect(badge).toHaveAttribute('aria-label', '1 to check');
  });

  test('a station needing a check opens in the reading with both buttons; a normal one has none; the check goes to a person to verify', async ({ page }) => {
    let body = '';
    await page.route('**/api/stations/2/check', route => { body = route.request().postData() ?? ''; return route.fulfill(json({ created: true, incident_id: 77 })); });
    await page.goto('/ops/stations');
    await rows(page).filter({ hasText: 'Haze 4' }).click();
    await expect(page.locator('#insp h2.ttl')).toHaveText('Haze 4');
    await expect(page.getByRole('button', { name: 'Ask a ranger to check' })).toHaveCount(0);
    await page.getByRole('button', { name: /All stations/ }).click();
    await rows(page).filter({ hasText: 'Valley 2' }).click();
    await expect(page.locator('#insp h2.ttl')).toHaveText('Valley 2');
    await expect(page.locator('#insp')).toContainText('well above this station');
    await expect(page.locator('#insp')).toContainText('not a fire');
    await expect(page.getByRole('button', { name: 'Mark checked' })).toBeVisible();
    await page.getByRole('button', { name: 'Ask a ranger to check' }).click();
    await expect(page.locator('.toast')).toHaveText('A person chooses who goes: the task goes to the officer they pick');
    await expect(page.locator('#insp')).toContainText('A person must still verify it');
    await page.getByLabel('Note (optional)').fill('smoke seen from the road');
    await page.getByRole('button', { name: 'Create the check' }).click();
    await expect(page.locator('#insp')).toContainText('Check created.');
    expect(JSON.parse(body)).toEqual({ note: 'smoke seen from the road' });
  });

  test('a silent station is said to be a gap, not quiet; "Mark checked" says it is not saved', async ({ page }) => {
    await page.goto('/ops/stations/3');
    await expect(page.locator('#insp h2.ttl')).toHaveText('Gap 3');
    await expect(page.locator('#insp')).toContainText('a gap in what is watched, not quiet');
    await page.getByRole('button', { name: 'Mark checked' }).click();
    await expect(page.locator('#insp')).toContainText('Marked on this screen only, not saved');
  });

  test('Escape goes back to all stations; the Network view lists what to visit', async ({ page }) => {
    await page.goto('/ops/stations');
    await rows(page).first().click();
    await expect(page.locator('#insp h2.ttl')).toHaveText('Valley 2');
    await page.keyboard.press('Escape');
    await expect(page.locator('#insp h2.ttl')).toHaveText('Lookout stations');
    await page.getByRole('button', { name: 'Network' }).click();
    await expect(page.locator('#insp')).toContainText('Gap 3');
    await expect(page.locator('#insp')).toContainText('Not reporting · Battery low');
    await expect(page.locator('#insp')).toContainText('node 9');
  });

  test('the map has a mast for every station, with its word as well as its mark', async ({ page }) => {
    await page.goto('/ops/stations');
    await expect(page.locator('.mast')).toHaveCount(4);
    await expect(page.locator('.mast .head.chk')).toContainText('Smoky air, rising 30 min');
    await expect(page.locator('.mast .head.gap')).toContainText('Silent for 3 h');
  });

  test('no stations: nothing is shown in their place', async ({ page }) => {
    await page.route('**/api/stations', route => route.fulfill(json({ label: '', items: [] })));
    await page.goto('/ops/stations');
    await expect(page.locator('#insp h2.ttl')).toHaveText('Nothing to show');
    await expect(page.locator('#insp')).toContainText('No stations are registered in your area yet.');
  });

  test('the server does not answer: an error state with Try again, not an empty list', async ({ page }) => {
    await page.route('**/api/stations', route => route.abort('connectionrefused'));
    await page.goto('/ops/stations');
    await expect(page.locator('#insp h2.ttl')).toHaveText('Stations not loaded');
    await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
  });
});

test.describe('Stations (range officer, phone)', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); await signedInAs(page, 'range_officer', 'Test Officer'); await mock(page); });

  test('the sheet peeks with the group counts; a station opens read only, with no way to create a check', async ({ page }) => {
    await page.goto('/field/stations');
    await expect(page.locator('#insp .eye')).toHaveText('Illustrative · none is deployed');
    await expect(page.locator('#insp .peek')).toHaveText('1 to check · 1 silent · 2 normal');
    await page.getByRole('button', { name: 'Show more of the reading' }).click();
    await rows(page).filter({ hasText: 'Valley 2' }).click();
    await expect(page.locator('#insp h2.ttl')).toHaveText('Valley 2');
    await expect(page.getByRole('button', { name: 'Ask a ranger to check' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark checked' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Directions to this station/ })).toHaveAttribute('href', /destination=20.4,85.9/);
  });
});

const shot = (name: string) => (process.env.SHOTDIR ? { path: `${process.env.SHOTDIR}/${name}.png` } : undefined);
for (const mode of ['day', 'night', 'sun'] as Mode[]) {
  for (const [name, size, role, path] of [['desk', { width: 1440, height: 900 }, 'control_room_operator', '/ops/stations'], ['phone', { width: 390, height: 844 }, 'range_officer', '/field/stations']] as const) {
    test(`axe: no serious or critical problem in ${mode} on the ${name}, in the list and with a station open`, async ({ page }) => {
      await inMode(page, mode);
      await signedInAs(page, role, 'Test Person'); await mock(page);
      await page.setViewportSize(size);
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      await expect(rows(page).first()).toBeVisible();
      const serious = async () => (await new AxeBuilder({ page }).analyze()).violations.filter(v => v.impact === 'critical' || v.impact === 'serious').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 140)}`);
      expect(await serious()).toEqual([]);
      await page.screenshot(shot(`stations-${name}-${mode}-list`));
      if (name === 'phone') await page.getByRole('button', { name: 'Show more of the reading' }).click();
      await rows(page).first().click();
      await expect(page.locator('#insp h2.ttl')).toHaveText('Valley 2');
      await page.waitForTimeout(500);   // the reading fades in over .18 s; axe must not read colours half way through it
      expect(await serious()).toEqual([]);
      await page.waitForTimeout(700);
      await page.screenshot(shot(`stations-${name}-${mode}`));
    });
  }
}
