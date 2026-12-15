import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inMode, json, signedInAs, type Mode } from './helpers';

// The satellite page is part of Fires now (BUILD_SPEC phase 9a): /ops/satellite redirects to /ops/fires?show=detections, and every detection is listed under its group.
const now = Date.now();
const hs = (id: number, lat: number, lon: number, state: string | null, group: string | null, min = 30) => ({ id, satellite: 'VIIRS_NOAA20_NRT', acq_datetime: new Date(now - min * 60_000).toISOString(), latitude: lat, longitude: lon, frp: 3.5, confidence: 'nominal', forest_state: state, age_minutes: min, quality_group: group, quality_reasons: group === 'unconfirmed' ? ['isolated_weak'] : group === 'known_source' ? ['industrial_near'] : [] });
const items = [...[1, 2, 3, 4, 5, 6].map(i => hs(i, 20.0 + i * 0.002, 85.0, 'OD', i === 1 ? 'likely' : 'unconfirmed')), hs(10, 22.5, 80.5, 'CG', 'known_source'), hs(11, 25.0, 77.0, null, 'outside_forest'), hs(12, 21, 79, 'MH', null)];
const freshness = { source: 'nasa-firms', fetched_at: new Date(now).toISOString(), age_seconds: 600, stale: null };
const insp = (p: Page) => p.locator('#insp');

test.describe('Satellite detections (in Fires)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedInAs(page, 'incident_commander', 'Lead Rao');
    await page.route('**/api/hotspots**', route => route.fulfill(json({ items, truncated: false, freshness, label: 'Satellite signal, not confirmed by a person' })));
    await page.route(/\/api\/fires(\?.*)?$/, route => route.fulfill(json({ generated_at: new Date(now).toISOString(), window_h: 96, counts: { active: 0, growing: 0, near_village: 0, no_task: 0, single: 0 }, items: [] })));
    await page.route('**/api/ops/events/scenes**', route => route.fulfill(json({ items: [] })));
  });

  test('the old address redirects to Fires with detections', async ({ page }) => {
    await page.goto('/ops/satellite');
    await expect(page).toHaveURL(/\/ops\/fires\?show=detections$/);
    await expect(page.getByRole('button', { name: 'All detections' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('every detection is listed under its group, none is hidden, and each says not confirmed', async ({ page }) => {
    await page.goto('/ops/fires?show=detections');
    await expect(insp(page).getByRole('status')).toContainText(`${items.length} detections`);
    const expected: Record<string, number> = { 'Likely fire': 1, 'Unconfirmed': 5, 'Not sorted': 1, 'Known heat source': 1, 'Outside forest': 1 };
    for (const [group, n] of Object.entries(expected)) {
      const block = insp(page).locator('section.blk', { has: page.locator('h3', { hasText: new RegExp(`^${group} · ${n}$`) }) });
      await expect(block.locator('.row')).toHaveCount(n);
    }
    await expect(page.getByTestId('map')).toHaveAttribute('data-points', String(items.length));
    await expect(insp(page).locator('.row', { hasText: 'Detection ·' }).first()).toContainText('not confirmed');
  });

  test('a detection reading gives the group and why, with no score or fire power; a state filter narrows the list', async ({ page }) => {
    await page.goto('/ops/fires?show=detections');
    await insp(page).locator('section.blk', { has: page.locator('h3', { hasText: /^Unconfirmed/ }) }).locator('.row').first().click();
    await expect(insp(page)).toContainText('alone and weak');
    await expect(insp(page)).toContainText('Groups only sort');
    const text = await insp(page).innerText(); expect(text).not.toMatch(/\d+\s?%/); expect(text.toLowerCase()).not.toMatch(/fire power|\bscore\b|\bmw\b/);
    await page.keyboard.press('Escape');
    await page.getByLabel('State').selectOption('CG');
    await expect(insp(page).locator('.row', { hasText: 'Detection ·' })).toHaveCount(1);
  });

  test('the map key is visible on the detections view', async ({ page }) => {
    await page.goto('/ops/fires?show=detections');
    await expect(page.getByTestId('map-key')).toContainText('Detection');
  });

  for (const mode of ['day', 'night', 'sun'] as Mode[]) {
    test(`no serious accessibility violations (${mode})`, async ({ page }) => {
      await inMode(page, mode); await page.goto('/ops/fires?show=detections');
      await expect(insp(page).locator('.row').first()).toBeVisible();
      const r = await new AxeBuilder({ page }).disableRules(['region']).analyze();
      expect(r.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
    });
  }
});
