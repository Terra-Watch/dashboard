import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inMode, json, signedInAs, type Mode } from './helpers';

// Phase 5, the Forecast screen (concept A): one screen for the control room and the range officer.
// Kind: browser integration with the API mocked from the shipped archive files. The map is MapLibre in the 2D sheet (the hermetic default); paints are read from `window.__twMap` (dev server only).
const DIR = '../backend/app/area_forecast_data';
const day = (d: string) => ({ ...JSON.parse(readFileSync(`${DIR}/${d}.json`, 'utf8')), scope: 'all' });
const march = day('2025-03-10');
const index = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8'));   // the demo scenes, as the server serves them
const dates = ['2025-02-05', '2025-02-18', '2025-03-04', '2025-03-10', '2025-04-24'];
const shot = (name: string) => (process.env.SHOTDIR ? { path: `${process.env.SHOTDIR}/${name}.png` } : undefined);
const top = march.areas.filter((a: { level: string }) => a.level === 'extreme').sort((a: { expected_fires: number }, b: { expected_fires: number }) => b.expected_fires - a.expected_fires)[0];   // the first row of the list
const inIndia = (plus: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + plus * 86_400_000));

/** A live forecast for today and/or tomorrow, made from a busy 2025 day without what a live forecast never carries (what was detected). */
async function live(page: Page, body: typeof march = march, days: number[] = [0, 1]) {
  const issued = days.map(inIndia);
  await page.route('**/api/area-forecast/dates', r => r.fulfill(json({ dates: issued, latest: issued.at(-1), mode: 'live' })));
  await page.route(/\/api\/area-forecast\/\d{4}-\d{2}-\d{2}$/, r => {
    const { outcome: _o, fire_cells: _c, ...rest } = body;
    r.fulfill(json({ ...rest, date: r.request().url().split('/').pop(), mode: 'live', areas: body.areas.map((a: object) => ({ ...a, fire_detected: undefined })) }));
  });
}
/** The archive (Past examples). The live routes answer with mode "replay" unless `live()` is called after this. */
async function mock(page: Page) {
  await page.route('**/api/area-forecast/dates', r => r.fulfill(json({ dates, latest: '2025-03-10', mode: 'replay' })));
  await page.route(/\/api\/area-forecast\/\d{4}-\d{2}-\d{2}$/, r => r.fulfill(json(day(r.request().url().split('/').pop() as string))));
  await page.route('**/api/area-forecast/archive/dates', r => r.fulfill(json({ dates, latest: '2025-04-24', mode: 'replay', typical: index.typical, scenes: index.scenes })));
  await page.route(/\/api\/area-forecast\/archive\/\d{4}-\d{2}-\d{2}$/, r => r.fulfill(json(day(r.request().url().split('/').pop() as string))));
  await page.route('**/api/notices**', r => r.fulfill(json({ items: [] })));
}
const control = async (page: Page, setup: (p: Page) => Promise<void> = p => live(p)) => { await signedInAs(page, 'control_room_operator', 'Desk Rao'); await mock(page); await setup(page); };

type Tw = { __twMap: { getPaintProperty(id: string, p: string): unknown; project(l: [number, number]): { x: number; y: number }; jumpTo(o: object): void } };
const paint = (page: Page, id: string, prop: string) => page.evaluate(([i, p]) => (window as unknown as Partial<Tw>).__twMap?.getPaintProperty(i, p), [id, prop]);
/** The level paint is on when the tint's opacity is an expression, off when it is one number. */
const levelsPainted = (page: Page) => expect.poll(async () => Array.isArray(await paint(page, 'forest-tint', 'fill-opacity')), { timeout: 15_000 });
const region = (page: Page) => page.locator('#insp').getByRole('heading', { level: 2 });
const THRESHOLDS = ['under 10 %', '10 % or more', '30 % or more', '60 % or more'];

test.describe('Forecast: the control room on a desk', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }); });

  test('opens on Today: the region reading counts areas by level and lists them highest first', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await expect(page.getByRole('heading', { level: 1, name: 'Forecast' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Which day' }).getByRole('button', { name: /^Today/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
    await expect(page.locator('#insp .eye')).toContainText(/^Today · .* · issued \d\d:\d\d$/);
    const counts = page.locator('table.counts tbody tr');
    await expect(counts).toHaveCount(4);
    for (const [i, word] of ['Extreme', 'High', 'Moderate', 'None'].entries()) await expect(counts.nth(i)).toContainText(word);
    const names = await page.locator('#insp .rows .row .nm').first().innerText();
    expect(names).toContain(top.name.replace(/^near /, ''));                  // highest level first, without "near"
    await expect(page.locator('#insp .rows .row').first()).toContainText('Extreme');
    await expect(page.locator('#insp .rows .row').first()).toContainText(/about \d in 10|almost certain|under 1 in 10/);
    await levelsPainted(page);
    await page.waitForTimeout(1500);
    await page.screenshot(shot('forecast-desk-2d'));
  });

  test('roads and tracks start switched off here, and a saved choice to show them wins', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await expect(region(page)).toBeVisible();
    await page.locator('.mtools button[aria-controls="layersPop"]').click();
    await expect(page.locator('#layersPop').getByLabel(/Roads and tracks/)).not.toBeChecked();
    await expect(page.locator('#layersPop').getByLabel(/Rivers and lakes/)).toBeChecked();
    await page.locator('#layersPop').getByLabel(/Roads and tracks/).check();
    await page.reload();
    await expect(region(page)).toBeVisible();
    await page.locator('.mtools button[aria-controls="layersPop"]').click();
    await expect(page.locator('#layersPop').getByLabel(/Roads and tracks/)).toBeChecked();
  });

  test('one failed base-map tile after the map has drawn does not raise the "map background could not be loaded" banner', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await expect(region(page)).toBeVisible();
    await page.waitForFunction(() => { const m = (window as unknown as { __twMap?: { isSourceLoaded(id: string): boolean } }).__twMap; return !!m && m.isSourceLoaded('osm'); });
    await page.evaluate(() => (window as unknown as { __twMap: { fire(t: string, e: object): void } }).__twMap.fire('error', { sourceId: 'osm', error: new Error('tile read failed') }));
    await page.waitForTimeout(500);
    await expect(page.getByText('The map background could not be loaded')).toHaveCount(0);
  });

  test('nothing on screen is a percentage except the four level thresholds, and no raw score appears', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await expect(region(page)).toBeVisible();
    const row = page.locator('#insp .rows .row').first(); await row.click();   // the area reading carries the thresholds in its badge
    await expect(page.locator('#insp .badge')).toBeVisible();
    for (const view of ['area', 'region']) {
      const text = await page.evaluate(() => document.body.innerText);
      let rest = text; for (const t of THRESHOLDS) rest = rest.split(t).join('');
      expect(rest, view).not.toMatch(/\d+\s?%/);
      expect(text.toLowerCase(), view).not.toContain('score');
      if (view === 'area') await page.getByRole('button', { name: 'All areas' }).click();
    }
    await expect(page.getByTestId('map-key')).toContainText('Chance a fire is detected in the area');
  });

  test('the key names four levels by word and says what the chance means; the old legend is gone', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    const key = page.getByTestId('map-key');
    for (const [word, from] of [['Extreme', '60 % or more'], ['High', '30 % or more'], ['Moderate', '10 % or more'], ['None', 'under 10 %']]) { await expect(key).toContainText(word); await expect(key).toContainText(from); }
    await expect(page.getByTestId('legend')).toHaveCount(0);
  });

  test('day switch: Tomorrow not issued shows that, paints no level and never borrows today', async ({ page }) => {
    await control(page, p => live(p, march, [0]));
    await page.goto('/ops/forecast');
    await levelsPainted(page);
    const seg = page.getByRole('group', { name: 'Which day' });
    await expect(seg.getByRole('button', { name: /Tomorrow.*not issued/ })).toBeVisible();
    await seg.getByRole('button', { name: /^Tomorrow/ }).click();
    await expect(seg.getByRole('button', { name: /^Tomorrow/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(region(page)).toHaveText('Not issued yet');
    await expect(page.locator('#insp')).toContainText('Nothing is shown in its place');
    await expect(page.locator('#insp .rows')).toHaveCount(0);
    expect(typeof await paint(page, 'forest-tint', 'fill-opacity')).toBe('number');        // no level paint
    expect(await paint(page, 'area-lv', 'line-opacity')).toBe(0);
    await expect(page.getByTestId('map-key')).toContainText('Tomorrow is not issued yet');
    await seg.getByRole('button', { name: /^Today/ }).click();
    await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
    await levelsPainted(page);
  });

  test('error: the banner and the reading say it, no other day is drawn in its place, Try again loads it', async ({ page }) => {
    await control(page, async p => { await p.route('**/api/area-forecast/dates', r => r.fulfill(json({ detail: 'boom' }, 500))); });
    await page.goto('/ops/forecast');
    await expect(page.getByRole('status').filter({ hasText: 'could not be loaded' })).toContainText("Today's forecast could not be loaded. No older forecast is shown in its place.");
    await expect(region(page)).toHaveText('Forecast not loaded');
    await expect(page.locator('#insp')).toContainText('No older forecast is shown in its place');
    await expect(page.locator('#insp .rows')).toHaveCount(0);
    await expect(page.locator('.chips')).toContainText('not received');
    expect(typeof await paint(page, 'forest-tint', 'fill-opacity')).toBe('number');
    await expect(page.getByRole('link', { name: 'Status page' })).toHaveAttribute('href', '/offline');
    await live(page);                                                              // the server is back
    await page.getByRole('button', { name: 'Try again' }).first().click();
    await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
    await expect(page.locator('.banner.on')).toHaveCount(0);
  });

  test('a replayed day on the live route is never shown as the live forecast', async ({ page }) => {
    await control(page, async () => undefined);                                    // the live routes answer with mode "replay"
    await page.goto('/ops/forecast');
    await expect(region(page)).toHaveText('No live forecast has been issued yet');
    await expect(page.locator('#insp .rows')).toHaveCount(0);
    expect(typeof await paint(page, 'forest-tint', 'fill-opacity')).toBe('number');
  });

  test('Past example: banner and REPLAY chip, neither day pressed, never mixed into live; Back to today returns', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
    await expect(page.locator('.chip.replay')).toHaveCount(0);                     // live: no REPLAY, no banner
    await expect(page.locator('.banner.on')).toHaveCount(0);
    await page.getByRole('button', { name: 'Past examples', exact: true }).click();
    const menu = page.getByRole('dialog', { name: 'Past examples' });
    await expect(menu).toContainText('Past examples, archived');
    await expect(menu).toContainText('The live forecast never shows example data.');
    await menu.getByRole('button', { name: /18 Feb 2025/ }).click();
    await expect(page.locator('.banner.example')).toContainText('Past example, 18 February 2025. Archived, not today\'s forecast.');
    await expect(page.locator('.chip.replay')).toContainText('REPLAY');
    await expect(page.locator('.chips')).not.toContainText('issued');
    await expect(page.getByRole('group', { name: 'Which day' }).getByRole('button', { pressed: true })).toHaveCount(0);
    await expect(page.locator('#insp .eye')).toContainText('Past example · Tuesday, 18 February');
    await expect(page.getByRole('button', { name: 'Past examples', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await levelsPainted(page);
    await page.waitForTimeout(1500);
    await page.screenshot(shot('forecast-example'));
    await page.getByRole('button', { name: 'Back to today' }).click();
    await expect(page.locator('.banner.on')).toHaveCount(0);
    await expect(page.locator('.chip.replay')).toHaveCount(0);
    await expect(page.locator('#insp .eye')).toContainText(/^Today/);
    await expect(page.getByRole('group', { name: 'Which day' }).getByRole('button', { name: /^Today/ })).toHaveAttribute('aria-pressed', 'true');
  });

  test('a Past example scene says what the forecast got right and wrong there, and the menu closes on Escape', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    const trigger = page.getByRole('button', { name: 'Past examples', exact: true });
    await trigger.click(); await expect(page.getByRole('dialog', { name: 'Past examples' })).toBeVisible();
    await page.keyboard.press('Escape'); await expect(page.getByRole('dialog', { name: 'Past examples' })).toBeHidden(); await expect(trigger).toBeFocused();
    await trigger.click();
    await page.getByRole('dialog', { name: 'Past examples' }).getByRole('button', { name: /Odisha · 10 Mar 2025/ }).click();
    await expect(page.locator('.banner.example')).toContainText('10 March 2025');
    await expect(page.getByLabel('State')).toHaveValue('OD');
    await expect(page.locator('#insp')).toContainText(/Odisha · 10 Mar 2025: 41 areas were rated High or Extreme and 31 of them had a fire; 2 of the 33 areas with a fire were rated lower \(missed\), and 10 rated High or Extreme had no fire \(false alarms\)/);
    await expect(page.locator('#insp .rows .row', { hasText: 'fire detected' }).first()).toBeVisible();
    await page.getByLabel('State').selectOption('');                               // the whole day: the national line
    await expect(page.locator('#insp')).toContainText(/What was detected on 2025-03-10: a fire was seen by satellite in/);
  });

  test('choosing an area opens its reading: what to do, what it means, places to look, and dims every other area', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await levelsPainted(page);
    await expect.poll(async () => JSON.stringify(await paint(page, 'forest-tint', 'fill-opacity'))).toMatch(/^\[/);
    expect(JSON.stringify(await paint(page, 'forest-tint', 'fill-opacity'))).not.toContain('"area"');                        // all areas at full strength
    await page.locator('#insp .rows .row').first().click();
    await expect(page.getByRole('button', { name: 'All areas' })).toBeVisible();
    await expect(region(page)).toHaveText(top.name.replace(/^near /, ''));
    await expect(page.locator('#insp .badge')).toContainText('Extreme');
    await expect(page.locator('#insp .badge')).toContainText('60 % or more');
    await expect(page.locator('#insp')).toContainText('What to do');
    await expect(page.locator('#insp')).toContainText('Warn villages and forest committees');
    await expect(page.locator('#insp')).toContainText('What it means');
    await expect(page.locator('#insp')).toContainText('It does not say where inside the area, how big or how long.');
    await expect(page.locator('#insp')).toContainText('Places to look · 11 km squares');
    await expect(page.locator('#insp .rows .row .ref').first()).toHaveText(/^[A-E][1-5]$/);       // 2D sheet: grid references
    // every other area steps back: the level expressions are `case area == chosen`, and the chosen area carries the sel feature state
    const after = JSON.stringify(await paint(page, 'forest-tint', 'fill-opacity'));
    expect(after).toContain('"case"'); expect(after).toContain(`"==",["get","area"],${top.id}`); expect(after).toContain('0.2');
    expect(JSON.stringify(await paint(page, 'area-lv', 'line-opacity'))).toContain(`"==",["get","area"],${top.id}`);
    expect(JSON.stringify(await paint(page, 'forest-pat', 'fill-opacity'))).toContain('0.25');
    await expect(page.getByTestId('print-sheet')).toHaveCount(0);                  // nothing to print until asked
    await page.waitForTimeout(1500);
    await page.screenshot(shot('forecast-area-2d'));
  });

  test('clicking an area on the map opens it', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await levelsPainted(page);
    type Idle = { isMoving(): boolean; areTilesLoaded(): boolean };
    const mapReady = () => page.evaluate(() => { const m = (window as unknown as { __twMap?: Idle }).__twMap; return !!m && !m.isMoving() && m.areTilesLoaded(); });
    await expect.poll(mapReady, { timeout: 15_000 }).toBe(true);   // wait for the map itself, not a fixed time: a slow runner draws later
    await page.evaluate(([lon, lat]) => (window as unknown as Tw).__twMap.jumpTo({ center: [lon - 0.2, lat - 0.2], zoom: 9, pitch: 0, bearing: 0 }), [top.lon, top.lat]);
    await page.waitForTimeout(300);   // let the jump start moving before asking whether it has stopped
    await expect.poll(mapReady, { timeout: 15_000 }).toBe(true);
    const box = (await page.getByTestId('map').boundingBox())!;
    await expect(async () => {   // the area layer can still be loading when the click lands: click again until it opens
      const at = await page.evaluate(([lon, lat]) => (window as unknown as Tw).__twMap.project([lon - 0.2, lat - 0.2]), [top.lon, top.lat]);
      await page.mouse.click(box.x + at.x, box.y + at.y);
      await expect(page.getByRole('button', { name: 'All areas' })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 20_000 });
  });

  test('Escape goes back to all areas and the area\'s row takes focus', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    const row = page.locator('#insp .rows .row').first();
    const id = await row.getAttribute('data-row');
    await row.click();
    await expect(page.getByRole('button', { name: 'All areas' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
    await expect(page.locator(`#insp [data-row="${id}"]`)).toBeFocused();
    await page.locator('#insp .rows .row').first().click();
    await page.getByRole('button', { name: 'All areas' }).click();                 // the back link does the same
    await expect(page.locator(`#insp [data-row="${id}"]`)).toBeFocused();
  });

  test('layers: Forecast levels can be switched off and the Layers popover closes on Escape', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await levelsPainted(page);
    const layers = page.getByRole('button', { name: 'Layers' });
    await layers.click();
    const pop = page.getByRole('dialog', { name: 'Layers' });
    await expect(pop).toContainText('Forecast levels'); await expect(pop).toContainText('Level words'); await expect(pop).not.toContainText('Stations');
    await pop.getByLabel(/Forecast levels/).uncheck();
    expect(await paint(page, 'area-lv', 'line-opacity')).toBe(0);
    await page.waitForTimeout(500);
    await page.screenshot(shot('forecast-layers'));
    await pop.getByLabel(/Forecast levels/).check();
    await page.keyboard.press('Escape'); await expect(pop).toBeHidden(); await expect(layers).toBeFocused();
  });

  test('Print patrol sheet: the sheet exists for print and shows the area, what to do and the places; the screen chrome does not print', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await page.addInitScript(() => { window.print = () => { (window as unknown as { __printed: number }).__printed = 1; }; });
    await page.evaluate(() => { window.print = () => { (window as unknown as { __printed: number }).__printed = 1; }; });   // the browser's dialog is not wanted in a test
    await page.locator('#insp .rows .row').first().click();
    await page.getByRole('button', { name: 'Print patrol sheet' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __printed?: number }).__printed)).toBe(1);
    const sheet = page.getByTestId('print-sheet');
    await expect(sheet).toBeHidden();                                               // on screen it is not shown
    await page.emulateMedia({ media: 'print' });
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('TerraWatch patrol sheet');
    await expect(sheet).toContainText(top.name.replace(/^near /, ''));
    await expect(sheet).toContainText('What to do'); await expect(sheet).toContainText('Places to look'); await expect(sheet).toContainText('Advisory forecast. Confirm with field observations.');
    await expect(sheet.locator('img')).toBeVisible();
    await expect(page.locator('#nav')).toBeHidden(); await expect(page.locator('#insp')).toBeHidden();
    expect(await page.evaluate(() => /\d+\s?%/.test(['under 10 %', '10 % or more', '30 % or more', '60 % or more'].reduce((t, p) => t.split(p).join(''), document.querySelector('.print-sheet')!.textContent!)))).toBe(false);
    await page.screenshot(shot('forecast-print'));
  });

  test('Area card: the message to forward, with Copy', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await control(page);
    await page.goto('/ops/forecast');
    await page.locator('#insp .rows .row').first().click();
    await page.getByRole('button', { name: 'Area card' }).click();
    const dialog = page.getByRole('dialog', { name: 'Area card' });
    await expect(dialog).toContainText('fire danger is Extreme');
    await dialog.getByRole('button', { name: 'Copy' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('fire danger is Extreme');
    await page.keyboard.press('Escape'); await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'All areas' })).toBeVisible();   // Escape closed the card only
  });

  test('with several states a State menu limits the list, the camera and the ground section', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await expect(page.locator('.prof-h')).toContainText('Choose an area to draw its ground section');   // several states: no line through all
    await page.getByLabel('State').selectOption('OD');
    const n = march.areas.filter((a: { state: string }) => a.state === 'OD').length;
    await expect(region(page)).toHaveText(`${n} areas, about 55 km each`);
    await expect(page.locator('#ctx .meta')).toHaveText('Odisha');
    await expect(page.locator('.prof-h')).toContainText('west to east across the region', { timeout: 15_000 });
    await expect(page.locator('.prof[data-ready="true"]')).toBeVisible({ timeout: 30_000 });
    await page.screenshot(shot('forecast-state'));
  });

  test('the ground section of an area names its line and reads the land', async ({ page }) => {
    await control(page);
    await page.goto('/ops/forecast');
    await page.locator('#insp .rows .row').first().click();
    await expect(page.locator('.prof-h')).toContainText('X–X′ through the places to look');
    await expect(page.locator('.prof[data-ready="true"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.prof .sp')).toContainText('height ×');
  });
});

test.describe('Forecast: the range officer on a phone', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 390, height: 844 }); });

  test('the same screen: the reading is a sheet with a peek and an open stop, Past examples sit in the reading', async ({ page }) => {
    await signedInAs(page, 'range_officer', 'Ranger Das'); await mock(page); await live(page);
    await page.goto('/field/forecast');
    await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
    const sheet = page.locator('#insp');
    expect(Math.round((await sheet.boundingBox())!.height)).toBe(168);             // peek
    await expect(page.locator('.prof')).toHaveCount(0);                            // the section shows only in the open sheet
    await expect(page.getByRole('button', { name: 'Past examples', exact: true })).toBeHidden();   // the desk menu is hidden; the block is in the reading
    const handle = page.getByRole('button', { name: 'Show more of the reading' });
    await handle.click();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.height)).toBeGreaterThan(500);   // 66 vh
    await expect(page.locator('#insp .prof')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Past examples, archived' })).toBeVisible();
    await page.getByRole('button', { name: /18 Feb 2025/ }).click();
    await expect(page.locator('.banner.example')).toBeVisible();
    await expect(page.locator('.chip.replay')).toBeVisible();
    await page.getByRole('button', { name: 'Back to today' }).click();
    await handle.focus(); await page.keyboard.press('Escape');
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.height)).toBe(168);
    await page.waitForTimeout(1500);
    await page.screenshot(shot('forecast-phone'));
    await page.locator('#insp .rows .row').first().click();
    await expect(page.getByRole('link', { name: 'Report what I find' })).toBeVisible();      // the ranger's way on from a forecast
    await expect(page.locator('#insp .peek')).toHaveText(/^Extreme · \d places to look$/);   // B1 draws the head, not the peek line (concept A hides it)
    await page.waitForTimeout(1500);
    await page.screenshot(shot('forecast-phone-area'));
  });

  test('the tab bar has Forecast current and a day not issued says so', async ({ page }) => {
    await signedInAs(page, 'range_officer', 'Ranger Das'); await mock(page); await live(page, march, [0]);
    await page.goto('/field/forecast');
    await expect(page.locator('#nav a[aria-current="page"]')).toContainText('Forecast');
    await page.getByRole('button', { name: /^Tomorrow/ }).click();
    await expect(region(page)).toHaveText('Not issued yet');
    await expect(page.locator('#insp .peek')).toHaveText('Issued daily in the evening, IST');
  });
});

for (const mode of ['day', 'night', 'sun'] as Mode[]) {
  for (const [name, size, role, path] of [['desk', { width: 1440, height: 900 }, 'control_room_operator', '/ops/forecast'], ['phone', { width: 390, height: 844 }, 'range_officer', '/field/forecast']] as const) {
    test(`axe: no serious or critical problem in ${mode} on the ${name}, in the region and in an area`, async ({ page }) => {
      await inMode(page, mode);
      await signedInAs(page, role, 'Test Person'); await mock(page); await live(page);
      await page.setViewportSize(size);
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      await expect(region(page)).toHaveText(`${march.areas.length} areas, about 55 km each`);
      await levelsPainted(page);
      const serious = async () => (await new AxeBuilder({ page }).analyze()).violations.filter(v => v.impact === 'critical' || v.impact === 'serious').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 140)}`);
      expect(await serious()).toEqual([]);
      await page.locator('#insp .rows .row').first().click();
      await expect(page.getByRole('button', { name: 'All areas' })).toBeVisible();
      expect(await serious()).toEqual([]);
      await page.waitForTimeout(1200);
      await page.screenshot(shot(`forecast-${name}-${mode}`));
    });
  }
}
