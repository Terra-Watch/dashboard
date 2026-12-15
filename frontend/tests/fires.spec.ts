import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inMode, json, mockCommunities, signedInAs, type Mode } from './helpers';

// Fires rewritten for the redesign (BUILD_SPEC phase 9a): one screen for the board and the fire, rows and a reading instead of cards; fires and detections are dashed blue "not confirmed".
const place = { name: 'Pathara', kind: 'village', lat: 22.4, lon: 80.1, km: 1.3, bearing: 'S', on_side: true };
const fire = (o: object = {}) => ({ id: 'abc0123456', lat: 22.5, lon: 80.1, bbox: [80.09, 22.49, 80.11, 22.51], first_seen: '2025-04-10T08:00:00Z', last_seen: '2025-04-12T08:00:00Z', age_h: 3, n_det: 9, n_passes: 3, area_km2: 3.1, frp_sum: 40,
  status: 'growing', kind: 'likely', grew_toward: 'SE', grew_deg: 135, passes: [{ t: '2025-04-10T08:00:00Z', n: 3, n_new: 3, area_km2: 1 }, { t: '2025-04-11T08:00:00Z', n: 3, n_new: 2, area_km2: 2 }, { t: '2025-04-12T08:00:00Z', n: 3, n_new: 2, area_km2: 3.1 }],
  places: [place], nearest: place, multi: true, tasked: false, attention: 60, ...o });
const ring = (x: number, y: number) => [[x, y], [x + 0.003, y], [x + 0.003, y + 0.003], [x, y + 0.003], [x, y]];
const detail = { ...fire(), footprints: [{ t: 'a', rings: [ring(80.09, 22.49)] }, { t: 'b', rings: [ring(80.093, 22.49)] }, { t: 'c', rings: [ring(80.096, 22.488)] }], detections: [], marks: [], stations: [{ id: 4, name: 'Ridge 4', km: 6.2 }], note: '' };
const board = { generated_at: '2025-04-12T09:00:00Z', window_h: 96, counts: { active: 2, growing: 1, near_village: 1, no_task: 2, single: 40 }, items: [fire(), fire({ id: 'def0123456', status: 'steady', nearest: null, places: [], tasked: true, kind: 'unconfirmed' })] };
const insp = (p: Page) => p.locator('#insp');

test.describe('Fires', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockCommunities(page);
    await signedInAs(page, 'incident_commander', 'Lead Rao');
    await page.route('**/api/ops/settings', route => route.fulfill(json({ corroboration: { radius_km: 2, window_minutes: 40 }, exposure_radii_km: null, scenario_enabled: false })));
    await page.route(/\/api\/fires(\?.*)?$/, route => route.fulfill(json(board)));
    await page.route('**/api/fires/abc0123456', route => route.fulfill(json(detail)));
    await page.route('**/api/ops/events/scenes**', route => route.fulfill(json({ items: [] })));
  });

  test('the list says how many need attention, lists fires by need as rows marked not confirmed, and sends a crew into the normal queue', async ({ page }) => {
    let sent = false;
    await page.route('**/api/fires/abc0123456/crew', route => { sent = true; return route.fulfill(json({ created: true, incident_id: 77 }, 201)); });
    await page.route('**/api/incidents/77**', route => route.fulfill(json({ id: 77, status: 'reported', notes: '', source: 'fire' })));
    await page.goto('/ops/fires');
    await expect(insp(page).getByRole('status').filter({ hasText: 'Active now 2' })).toContainText('growing 1 · within 2 km of a village 1 · no check yet 2');
    const rows = page.getByRole('list', { name: 'Fires' }).locator('.row');
    await expect(rows.first()).toContainText('near Pathara'); await expect(rows.first()).toContainText('growing'); await expect(rows.first()).toContainText('not confirmed');
    await expect(rows.nth(1)).toContainText('check open');
    await expect(insp(page)).toContainText('40 fires seen only once are hidden');
    await rows.first().click();
    await expect(insp(page).locator('.ttl')).toHaveText('near Pathara');
    await expect(insp(page).getByTestId('happened')).toContainText('Seen 3 times over 2 days, about 3.1 km² so far. At the last look it had grown toward the south-east.');
    await insp(page).getByRole('button', { name: 'Send a crew' }).click();
    await expect.poll(() => sent).toBe(true);
  });

  test('the fire reading shows observed facts, steps through the looks (footprints are dashed blue), and says no prediction exists', async ({ page }) => {
    await page.goto('/ops/fires/abc0123456');
    await expect(insp(page).getByTestId('happened')).toBeVisible();
    await expect(insp(page)).toContainText('No spread outlook is made for a fire that is burning now.');
    await expect(insp(page)).toContainText('Where it may spread next is not available for live fires yet.');
    await expect(page.getByTestId('map')).toHaveAttribute('data-polygons', '3');
    await insp(page).getByRole('button', { name: /3 detections · 1 km²/ }).click();
    await expect(page.getByTestId('map')).toHaveAttribute('data-polygons', '1');
    await expect(insp(page).getByText('Places in reach')).toBeVisible();
    await expect(insp(page).getByRole('link', { name: 'Ridge 4' })).toBeVisible();
    await expect(insp(page)).not.toContainText('Fire power');
  });

  test('marking a fire out is one click and says what happens next', async ({ page }) => {
    let body: unknown = null;
    await page.route('**/api/fires/abc0123456/mark', route => { body = route.request().postDataJSON(); return route.fulfill(json({ fire: 'abc0123456', status: 'out' })); });
    await page.goto('/ops/fires/abc0123456');
    await insp(page).getByRole('button', { name: 'Out', exact: true }).click();
    await expect(insp(page).getByText('Marked. It leaves the board unless the satellite sees it again.')).toBeVisible();
    expect(body).toMatchObject({ status: 'out' });
  });

  // Phase 6 (Around me) deleted the range officer's own fires page: "mark one not a forest fire" and "disaster alerts nearest to you" are no longer on the officer's screen
  // (they stay on the control-room Fires screen and Map); what is kept is that the old address lands on Around me and a ranger sees satellite heat, nearest first, as not confirmed.
  test('a ranger who opens the old fires address lands on Around me and sees the heat there, not confirmed', async ({ page, context }) => {
    await signedInAs(page, 'range_officer', 'Ranger');
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: [] })));
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 22.45, longitude: 80.1 });
    await page.goto('/field/fires');
    await expect(page).toHaveURL(/\/field\/tasks\?show=fires$/);
    await page.getByRole('button', { name: 'Locate' }).click();
    const rows = page.locator('#insp .rows .row');
    await expect(rows.first()).toContainText('Satellite heat near Pathara');
    await expect(rows.first()).toContainText('satellite heat, not confirmed');
    await expect(rows.first()).toContainText('5.6 km');
  });

  test('the map key says what the marks mean, on Fires', async ({ page }) => {
    await page.goto('/ops/fires');
    const key = page.getByTestId('map-key'); await expect(key).toBeVisible();
    await expect(key).toContainText('Fire from satellite'); await expect(key).toContainText('not confirmed'); await expect(key).toContainText('Known source or outside forest');
  });

  for (const mode of ['day', 'night', 'sun'] as Mode[]) for (const vp of [[1440, 900], [390, 844]]) {
    test(`no serious accessibility violations (${mode}, ${vp[0]}px) on the list and the fire reading`, async ({ page }) => {
      await inMode(page, mode); await page.setViewportSize({ width: vp[0], height: vp[1] });
      for (const url of ['/ops/fires', '/ops/fires/abc0123456']) {
        await page.goto(url); await expect(insp(page).locator('.ttl')).toBeVisible();
        const r = await new AxeBuilder({ page }).disableRules(['region']).analyze(); expect(r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 90)}`), url).toEqual([]);
      }
    });
  }
});
