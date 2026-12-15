import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { inMode } from './helpers';

// Phase 4: the reading kit and its states on the dev-only page /__ground. Kind: browser component check (no backend). The ground section reads the DEM files shipped in public/tiles.
const open = async (page: Page) => {
  await page.goto('/__ground');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-testid="ground-section"] .prof[data-ready="true"]')).toBeVisible({ timeout: 30_000 });
};
const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`);

for (const mode of ['day', 'night', 'sun'] as const) {
  test(`ground kit: every state has no serious axe problem in ${mode}`, async ({ page }) => {
    await inMode(page, mode);
    await open(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
    expect(await serious(page)).toEqual([]);
  });
}

test('the states say what is missing and show nothing in its place', async ({ page }) => {
  await open(page);
  const loading = page.getByTestId('loading');
  await expect(loading.locator('.skel')).toHaveCount(8);
  await expect(loading.getByRole('status')).toHaveText('Loading the forecast');
  await expect(page.getByTestId('empty').getByRole('heading', { name: 'Not issued yet' })).toBeVisible();
  await expect(page.getByTestId('empty')).toContainText('an older forecast would read as tomorrow');
  await expect(page.getByTestId('error').getByRole('heading', { name: 'Forecast not loaded' })).toBeVisible();
  await expect(page.getByTestId('error').getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page.getByTestId('statecard').getByRole('heading', { name: 'Nothing to show' })).toBeVisible();
});

test('levels are told by a word and a framed pattern, never colour alone', async ({ page }) => {
  await open(page);
  const badges = page.getByTestId('badges');
  for (const [word, from] of [['Extreme', '60 % or more'], ['High', '30 % or more'], ['Moderate', '10 % or more'], ['None', 'under 10 %']]) {
    await expect(badges).toContainText(word); await expect(badges).toContainText(from);
  }
  const fills = await page.getByTestId('swatches').locator('svg.sw rect').evaluateAll(rs => rs.map(r => [r.getAttribute('fill'), r.getAttribute('stroke')]));
  expect(fills.length).toBe(9);
  for (const [fill, stroke] of fills) { expect(fill).toMatch(/^url\(#sp-/); expect(stroke).toBe('var(--c-line2)'); }
  for (const id of ['moderate', 'high', 'extreme', 'none', 'band3', 'band2', 'band1', 'burned', 'look']) expect(await page.locator(`pattern#sp-${id}`).count()).toBe(1);
});

test('rows: arrow keys move between rows, the current row is marked, bearings read as a straight line', async ({ page }) => {
  await open(page);
  const rows = page.getByRole('list', { name: 'Places to look' }).locator('.row');
  await rows.first().focus();
  await page.keyboard.press('ArrowDown'); await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await expect(rows.nth(2)).toBeFocused();
  await page.keyboard.press('ArrowUp'); await expect(rows.nth(1)).toBeFocused();
  await expect(rows.first()).toHaveAttribute('aria-current', 'true');
  const around = page.getByTestId('around');
  await expect(around).toContainText('Straight line, not a route · climb 424 m, down 48 m');
  await expect(around.locator('.bearing .d')).toHaveText('2.0 km');
  await expect(around.locator('.bearing .s')).toHaveText('west · 249°');
  await expect(around).toContainText('satellite heat, not confirmed');
  await expect(around.locator('svg.brg rect[stroke-dasharray="3 2"]')).toHaveCount(1);           // the unconfirmed mark is dashed
});

test('buttons record once, the toggle keeps its state, and a toast replaces the one before it', async ({ page }) => {
  await open(page);
  const area = page.getByTestId('area');
  const record = area.getByRole('button', { name: 'Record offline' });
  await record.click();
  await expect(area.getByRole('button', { name: 'Kept on this phone, sends when online' })).toHaveAttribute('data-done', 'true');
  const tg = area.getByRole('button', { name: 'Show burned area' });
  await expect(tg).toHaveAttribute('aria-pressed', 'false'); await tg.click(); await expect(tg).toHaveAttribute('aria-pressed', 'true');
  const box = page.locator('.toast');
  await expect(box).not.toHaveClass(/on/);
  await page.getByTestId('error').getByRole('button', { name: 'Try again' }).click();
  await expect(box).toHaveText('Trying again…'); await expect(box).toHaveClass(/on/);
  await page.getByTestId('error').getByRole('button', { name: 'Status page' }).click();
  await expect(box).toHaveText('Not drawn in this gallery'); await expect(page.locator('.toast.on')).toHaveCount(1);
  await expect(box).not.toHaveClass(/on/, { timeout: 5000 });                                      // 2600 ms
});

test('banners: offline, error and example keep their mark, text and button', async ({ page }) => {
  await open(page);
  await expect(page.getByTestId('banner-offline').getByRole('status')).toContainText('Offline. Showing the forecast saved at 17:42 on 18 Feb.');
  await expect(page.getByTestId('banner-error').getByRole('button', { name: 'Try again' })).toBeVisible();
  const ex = page.getByTestId('banner-example').locator('.banner');
  await expect(ex).toHaveClass(/example/); await expect(ex.locator('.mk')).toHaveText('E'); await expect(ex.getByRole('button', { name: 'Back to today' })).toBeVisible();
  expect(await ex.evaluate(e => getComputedStyle(e).backgroundImage)).toContain('repeating-linear-gradient');
});

test('ground section: heights come from the shipped DEM, the header carries the facts, the unconfirmed mark is dashed', async ({ page }) => {
  await open(page);
  const strip = page.getByTestId('ground-section');
  await expect(strip.locator('.prof-h b')).toHaveText('Ground section');
  await expect(strip.locator('.profS')).toContainText('X–X′');
  await expect(strip.locator('.sp')).toHaveText(/^\d+ km · height ×\d+$/);
  await expect(strip.locator('svg.cut')).toHaveAttribute('aria-hidden', 'true');
  await expect(strip.locator('svg.cut text', { hasText: /^\d+ m$/ })).toHaveCount(1);
  expect(await strip.locator('svg.cut path[fill^="url(#sp-"]').count()).toBeGreaterThanOrEqual(3);
  await expect(strip.locator('svg.cut rect[stroke-dasharray="3 2"]')).toHaveCount(1);
  const top = Number((await strip.locator('svg.cut text', { hasText: /^\d+ m$/ }).textContent())!.replace(' m', ''));
  expect(top).toBeGreaterThan(100); expect(top).toBeLessThan(1500);                                  // Odisha and Chhattisgarh uplands, not sea level or a missing tile
});

test.describe('phone sheet', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('peeks, opens from the handle, shows the section only when open, closes with Escape', async ({ page }) => {
    await open(page).catch(() => undefined);
    await page.goto('/__ground');
    const sheet = page.locator('#insp'), handle = sheet.getByRole('button', { name: 'Show more of the reading' });
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect(Math.round((await sheet.boundingBox())!.height)).toBe(168);                                // peek
    await expect(sheet.locator('.prof')).toHaveCount(0);
    await handle.click();
    await expect(handle).toHaveAttribute('aria-expanded', 'true'); await expect(sheet).toHaveClass(/open/);
    await expect(sheet.locator('.prof[data-ready="true"]')).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.height)).toBe(Math.round(844 * 0.66));
    expect(Math.round((await sheet.locator('.prof').boundingBox())!.height)).toBe(92);
    await page.keyboard.press('Escape');
    await expect(handle).toHaveAttribute('aria-expanded', 'false'); await expect(handle).toBeFocused();
    await expect(sheet.locator('.prof')).toHaveCount(0);
  });
  test('a swipe up on the handle opens it, a swipe down closes it', async ({ page }) => {
    await page.goto('/__ground');
    const sheet = page.locator('#insp'), handle = sheet.locator('.handle');
    const b = (await handle.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 50); await page.mouse.up();
    await expect(sheet).toHaveClass(/open/);
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.height)).toBe(Math.round(844 * 0.66));   // the .22 s height change has finished
    const b2 = (await handle.boundingBox())!, y2 = b2.y + b2.height / 2;
    await page.mouse.move(x, y2); await page.mouse.down(); await page.mouse.move(x, y2 + 50); await page.mouse.up();
    await expect(sheet).not.toHaveClass(/open/);
  });
});
