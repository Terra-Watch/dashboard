import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { inMode, type Mode } from './helpers';

test.describe('landing page', () => {
  test.beforeEach(async ({ page }) => { await page.route('**/api/public/status', route => route.fulfill({ status: 404, body: '' })); });

  test('the page loads with no console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the brand mark in the top bar is the TW Monogram with the name TerraWatch', async ({ page }) => {
    await page.goto('/');
    const mark = page.locator('.pb-top .brand').getByRole('img', { name: 'TerraWatch' });
    await expect(mark).toBeVisible();
    await expect(mark.locator('path[fill="#d42a40"]')).toHaveCount(1); // red only on the counter
  });

  test('the installed app opens a signed-in person on their own workspace; a visitor still sees the introduction', async ({ page }) => {
    await page.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }));
    await page.goto('/?source=pwa');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Next-day forest fire forecasts for forest departments');
    await page.addInitScript(() => { localStorage.setItem('resq_token', 't'); localStorage.setItem('resq_user', JSON.stringify({ id: 3, name: 'Asha', email: 'a@x.in', role: 'field_crew' })); });
    await page.goto('/?source=pwa');
    await expect(page).toHaveURL(/\/field\/tasks/);
  });

  test('introduces the product with its four sections and the four actions, and shows no raw text keys', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Next-day forest fire forecasts for forest departments');
    for (const name of ['What it tells you for tomorrow', 'How far to trust it', 'What it does not do', 'Who it is for']) await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' }).first()).toHaveAttribute('href', '/login');
    await expect(page.getByRole('link', { name: 'Request access' }).first()).toHaveAttribute('href', '/request-access');
    await expect(page.getByRole('link', { name: 'Report a fire' }).first()).toHaveAttribute('href', '/login?next=/citizen/report');
    await expect(page.getByRole('link', { name: 'Call 112' }).first()).toHaveAttribute('href', 'tel:112');
    await expect(page.getByRole('navigation').getByRole('link', { name: /community/i })).toHaveCount(0);
    const text = await page.locator('body').innerText();
    expect(text).not.toMatch(/\blanding\.[a-z0-9_]+\./i);
    expect(text).not.toMatch(/\bdemo(nstration)?s?\b|\bexperiment/i);
  });

  test('the status table names what is running, with the status word in its box', async ({ page }) => {
    await page.goto('/');
    const rows = page.locator('.pb-status li');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('Next-day forecast');
    await expect(rows.nth(0).locator('.pb-st')).toHaveText('Built');
    await expect(rows.nth(2).locator('.pb-st')).toHaveText('Replay only');
    await expect(rows.nth(3).locator('.pb-st')).toHaveText('Illustrative');
    await expect(rows.nth(3)).toContainText('None deployed.');
  });

  test('the hero map has alt text and its level key; the outlook picture has alt text and loads', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('svg.pb-mapsvg.dk')).toHaveAttribute('aria-label', /Karnataka and Tamil Nadu for 18 February 2025/);
    const key = page.locator('.pb-lg');
    for (const [word, from] of [['Extreme', '60% or more'], ['High', '30% or more'], ['Moderate', '10% or more'], ['None', 'under 10%']]) await expect(key).toContainText(`${word}${from}`);
    await expect(key.locator('svg.sw')).toHaveCount(4);
    const pic = page.getByRole('img', { name: /Spread outlook map of an archived fire near Chhuipani/ });
    await pic.scrollIntoViewIfNeeded();
    await expect.poll(() => pic.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
  });

  for (const [width, gutter] of [[1440, 28], [390, 0]] as const) {
    test(`the sheet uses the full width at ${width} px (no centred column)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/');
      const box = await page.locator('.pb-doc').boundingBox();
      expect(box?.x).toBeCloseTo(gutter, 0);
      expect(box?.width).toBeCloseTo(width - 2 * gutter, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }

  for (const mode of ['day', 'night', 'sun'] as Mode[]) {
    test(`no serious accessibility violations (${mode}, phone and desktop)`, async ({ page }) => {
      await inMode(page, mode);
      for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        await page.setViewportSize(viewport);
        await page.goto('/');
        await page.getByRole('heading', { name: 'Who it is for' }).scrollIntoViewIfNeeded();
        const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        const serious = result.violations.filter(item => item.impact === 'serious' || item.impact === 'critical');
        expect(serious.map(item => `${item.id}: ${item.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
      }
    });
  }

  test('concept A tokens: Atkinson type, 3px controls, ink on the bar colour, level words with each swatch', async ({ page }) => {
    await page.goto('/');
    const css = (sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
    expect(await css('.pb', 'background-color')).toBe('rgb(242, 242, 240)');
    expect(await css('.pb', 'font-family')).toContain('Atk');
    expect(await css('.pb-top', 'height')).toBe('52px');
    expect(await css('.pb-panel', 'background-color')).toBe('rgb(255, 255, 255)');
    expect(await css('.tbtn.pri', 'border-radius')).toBe('3px');
    expect(await css('.pb-hero', 'grid-template-columns')).toMatch(/392px$/);
    await expect(page.locator('.chip.replay')).toContainText('REPLAY');
  });
});
