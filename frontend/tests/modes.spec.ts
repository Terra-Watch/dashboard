import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { inMode, json, signedInAs, type Mode } from './helpers';

// Phase 1 smoke: the three light modes carry concept A's chrome values, and the old screens have no serious axe problem in any of them.
const CHROME: Record<Mode, Record<string, string>> = {
  day: { '--c-bar': '#f2f2f0', '--c-panel': '#ffffff', '--c-raise': '#efefed', '--c-line': '#dcdcd8', '--c-line2': '#9b9c98', '--c-ink': '#141516', '--c-ink2': '#45474b', '--c-ink3': '#5f6266', '--unconf': '#2550d0' },
  night: { '--c-bar': '#101112', '--c-panel': '#17181a', '--c-raise': '#212224', '--c-line': '#2e3033', '--c-line2': '#505257', '--c-ink': '#e4e4e1', '--c-ink2': '#aeb0b4', '--c-ink3': '#8e9095', '--unconf': '#7e9dff' },
  sun: { '--c-bar': '#ffffff', '--c-panel': '#ffffff', '--c-raise': '#ececec', '--c-line': '#7a7a7a', '--c-line2': '#000000', '--c-ink': '#000000', '--c-ink2': '#1a1a1a', '--c-ink3': '#333333', '--unconf': '#0f3cc4' },
};

for (const mode of ['day', 'night', 'sun'] as const) {
  test.describe(`mode ${mode}`, () => {
    test('/login: tokens, font and axe', async ({ page }) => {
      await inMode(page, mode);
      await page.goto('/login');
      await expect(page.getByRole('heading', { name: 'Sign in' }).first()).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      const read = await page.evaluate(names => { const s = getComputedStyle(document.documentElement); return Object.fromEntries(names.map(n => [n, s.getPropertyValue(n).trim()])); }, Object.keys(CHROME[mode]));
      expect(read).toEqual(CHROME[mode]);
      expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^Atk\b/);
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
    });

    test('/ops/queue: neutral chrome and axe', async ({ page }) => {
      await inMode(page, mode);
      await signedInAs(page, 'incident_commander', 'Lead');
      await page.route('**/api/ops/settings', route => route.fulfill(json({ corroboration: null, exposure_radii_km: null, feed_stale_minutes: null, scenario_enabled: false })));
      await page.route('**/api/incidents', route => route.fulfill(json([])));
      await page.route('**/api/inbox', route => route.fulfill(json({ items: [], unread: 0 })));
      await page.goto('/ops/queue');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const bg = await page.evaluate(() => getComputedStyle(document.querySelector('[data-rq-app]')!).backgroundColor);
      const hex = CHROME[mode]['--c-bar'];
      const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
      expect(bg).toBe(`rgb(${r}, ${g}, ${b})`);
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
    });
  });
}
