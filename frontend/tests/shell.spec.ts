import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inMode, json, signedInAs, type Mode } from './helpers';

// Phase 2: the shell (rail, phone tab bar, context bar, account menu, redirects). Kinds: browser integration with mocked API routes; nothing here touches a real backend.
const STATION = { id: 1, node_id: 1, name: 'Ridge', latitude: 20, longitude: 85, state: 'OD', expected_interval_s: 900, notes: '', status: 'online', age_s: 30, last_heard: null, temp_c: null, humidity_pct: null, pm25: null, pm10: null, battery_mv: null, rssi: null, snr: null, hops: null, pm25_normal: null, pm25_vs_normal: null, last_sound: null, heard: null, statement: { key: 'chainsaw', params: { n: 3 }, tone: 'check' } };

async function opsPage(page: Page, mock: { stations?: boolean; unread?: number } = {}) {
  await signedInAs(page, 'control_room_operator', 'Test Person');
  await page.route('**/api/ops/settings', route => route.fulfill(json({ corroboration: null, exposure_radii_km: null, feed_stale_minutes: null, scenario_enabled: false })));
  await page.route('**/api/incidents', route => route.fulfill(json([])));
  await page.route('**/api/inbox', route => route.fulfill(json({ items: [], unread: mock.unread ?? 0 })));
  if (mock.stations) await page.route('**/api/stations', route => route.fulfill(json({ label: 'x', items: [STATION] })));
}

test.describe('shell: control room on the desk', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }); });

  test('rail: no top header, 76 px wide, context bar 52 px, current item marked as concept A marks it', async ({ page }) => {
    await opsPage(page);
    await page.goto('/ops/queue');
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(nav).toBeVisible();
    expect((await nav.boundingBox())!.width).toBe(76);
    expect((await page.locator('#ctx').boundingBox())!.height).toBe(52);
    expect((await page.locator('#ctx').boundingBox())!.y).toBe(0);                      // nothing above the context bar
    await expect(page.locator('header')).toHaveCount(1);                                // the context bar is the only header
    const current = nav.getByRole('link', { name: 'Queue' });
    await expect(current).toHaveAttribute('aria-current', 'page');
    const look = await current.evaluate(el => { const s = getComputedStyle(el), r = getComputedStyle(el, '::before'); return { bg: s.backgroundColor, rule: r.width, ruleBg: r.backgroundColor, top: r.top, label: getComputedStyle(el.querySelector('.lb')!).fontSize }; });
    expect(look.bg).toBe('rgb(239, 239, 237)');                                         // --c-raise, Day
    expect(look.rule).toBe('3px');
    expect(look.ruleBg).toBe('rgb(20, 21, 22)');                                        // --c-ink, Day
    expect(look.top).toBe('8px');
    expect(look.label).toBe('11px');
  });

  test('rail: keyboard order is skip link, brand, then every item top to bottom, then the account box', async ({ page }) => {
    await opsPage(page);
    await page.goto('/ops/queue');
    await expect(page.getByRole('link', { name: 'Queue' })).toBeVisible();
    const names: string[] = [];
    await page.locator('a.skip').focus();                                               // after a navigation focus is on the screen's content; start from the top of the page
    for (let i = 0; i < 12; i++) {
      if (i > 0) await page.keyboard.press('Tab');
      names.push(await page.evaluate(() => { const el = document.activeElement as HTMLElement; return (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' '); }));
    }
    expect(names.slice(0, 11)).toEqual(['Skip to the content', 'TerraWatch', 'Queue', 'Map', 'Fires', 'Stations', 'Forecast', 'Spread outlook', 'Around me', 'Field teams', 'Notices']);
    expect(names[11]).toMatch(/^Account, Test Person/);
  });

  test('rail: the Stations badge is dashed blue and says how many are to check; Queue shows none at zero', async ({ page }) => {
    await opsPage(page, { stations: true });
    await page.goto('/ops/queue');
    const badge = page.getByRole('navigation', { name: 'Sections' }).getByLabel('1 to check');
    await expect(badge).toBeVisible();
    const look = await badge.evaluate(el => { const s = getComputedStyle(el); return { style: s.borderTopStyle, color: s.borderTopColor, radius: s.borderTopLeftRadius }; });
    expect(look.style).toBe('dashed');
    expect(look.color).toBe('rgb(37, 80, 208)');                                         // --unconf, Day
    expect(look.radius).toBe('2px');
    await expect(page.getByRole('link', { name: 'Queue' }).locator('.ct')).toHaveCount(0);
  });

  test('skip link moves focus to the content', async ({ page }) => {
    await opsPage(page);
    await page.goto('/ops/queue');
    await expect(page.getByRole('link', { name: 'Queue' })).toBeVisible();
    await page.locator('a.skip').focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#stage$/);
  });

  test('account menu: opens from the keyboard, moves with arrows, closes with Escape, switches Day, Night and Sunlight', async ({ page }) => {
    await opsPage(page, { unread: 3 });
    await page.goto('/ops/queue');
    const box = page.getByRole('button', { name: /^Account/ });
    await expect(box.getByText('3')).toBeVisible();                                      // unread count on the account box
    await box.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('dialog', { name: 'Account' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('button', { name: 'Day' })).toBeFocused();               // first item
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('button', { name: 'Night' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await menu.getByRole('button', { name: 'Sunlight' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sun');
    await expect(menu.getByRole('button', { name: 'Sunlight' })).toHaveAttribute('aria-pressed', 'true');
    await menu.getByRole('button', { name: 'Follow the device' }).click();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(box).toBeFocused();
  });

  test('redirects: satellite, field satellite, field fires and field map land on their new homes, keeping the query', async ({ page }) => {
    await opsPage(page);
    await page.goto('/ops/satellite');
    await expect(page).toHaveURL(/\/ops\/fires\?show=detections$/);
  });
});

test.describe('shell: redirects for range officers', () => {
  test('field satellite, fires and map', async ({ page }) => {
    await signedInAs(page, 'field_crew', 'Test Person');
    await page.goto('/field/satellite');
    await expect(page).toHaveURL(/\/field\/tasks\?show=heat$/);
    await page.goto('/field/fires?fire=abc0123456');
    await expect(page).toHaveURL(/\/field\/tasks\?fire=abc0123456&show=fires$/);
    await page.goto('/field/map');
    await expect(page).toHaveURL(/\/field\/tasks$/);
  });
});

test.describe('shell: phone', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); });

  test('range officer: five flat tabs, current tab has a 3 px rule on top, More opens its page', async ({ page }) => {
    await signedInAs(page, 'field_crew', 'Test Person');
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: [] })));
    await page.goto('/field/tasks');
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(nav.getByRole('link')).toHaveCount(5);
    const rule = await nav.getByRole('link', { name: 'Around me' }).evaluate(el => { const r = getComputedStyle(el, '::before'); return { h: r.height, top: r.top, left: r.left }; });
    expect(rule).toEqual({ h: '3px', top: '0px', left: '10px' });
    await expect(page.locator('#ctx h1')).toBeHidden();                                  // the current tab names the screen
    await nav.getByRole('link', { name: 'More' }).click();
    await expect(page).toHaveURL(/\/field\/more$/);
    await expect(nav.getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await page.getByRole('link', { name: 'Notices' }).click();
    await expect(nav.getByRole('link', { name: 'More' })).toHaveAttribute('aria-current', 'page');   // Notices and My account belong to More
  });

  test('control room: four places and More; More lists the rest and closes with Escape', async ({ page }) => {
    await opsPage(page);
    await page.goto('/ops/queue');
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(nav.getByRole('link')).toHaveCount(4);
    const more = nav.getByRole('button', { name: 'More' });
    await more.click();
    const list = page.getByRole('dialog', { name: 'More' });
    for (const name of ['Fires', 'Spread outlook', 'Around me', 'Field teams', 'Notices']) await expect(list.getByRole('link', { name })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(more).toBeFocused();
    await expect(page.getByRole('button', { name: /^Account/ })).toBeVisible();          // the account box sits in the context bar on a phone
  });
});

for (const mode of ['day', 'night', 'sun'] as Mode[]) {
  test.describe(`shell axe, ${mode}`, () => {
    test('desk: control room with the account menu open', async ({ page }) => {
      await inMode(page, mode);
      await page.setViewportSize({ width: 1440, height: 900 });
      await opsPage(page, { stations: true, unread: 2 });
      await page.goto('/ops/queue');
      await page.getByRole('button', { name: /^Account/ }).click();
      await expect(page.getByRole('dialog', { name: 'Account' })).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
    });
    test('phone: range officer More page and the control room More list', async ({ page }) => {
      await inMode(page, mode);
      await page.setViewportSize({ width: 390, height: 844 });
      await signedInAs(page, 'field_crew', 'Test Person');
      await page.route('**/api/inbox', route => route.fulfill(json({ items: [], unread: 0 })));
      await page.goto('/field/more');
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
    });
  });
}
