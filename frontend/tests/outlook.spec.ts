import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { inMode, json, signedInAs, type Mode } from './helpers';

// Phase 7, the Spread outlook (concept A `&screen=spread`). Kind: browser integration, the API mocked from the shipped replay run; the map is the 2D sheet (the hermetic default),
// paints and sources are read from `window.__twMap` (dev server only). The outlook is a ranking: no time, no chance. Archived fires are never shown as live; live runs are tested at the end.
const RUN = '../backend/app/fire_spread_data/replay-outlook-20250304T1941';
const events = JSON.parse(readFileSync(`${RUN}/events.json`, 'utf8'));
const skill = JSON.parse(readFileSync(`${RUN}/skill.json`, 'utf8'));
const file = (name: string) => JSON.parse(readFileSync(`${RUN}/${name}`, 'utf8'));
const shot = (name: string) => (process.env.SHOTDIR ? { path: `${process.env.SHOTDIR}/${name}.png` } : undefined);
const FIRST = events.fires[0].event as string;   // the Karnataka fire near Bommaganahalli

async function mock(page: Page, calls: string[] = []) {
  await page.route('**/api/fire-spread/**', async r => {
    const url = r.request().url(); calls.push(url);
    const p = url.split('/api/fire-spread/')[1].split('/');
    if (p.join('/') === 'runs/latest') return r.fulfill(json({ ...events, skill }));
    const [, ev, a, b] = p;
    if (a === 'layer') return r.fulfill(json(file(`${ev}_${b}_${p[4]}h.geojson`)));
    if (a === 'pixels') return r.fulfill(json(file(`${ev}_pixels.geojson`)));
    if (a === 'burned') return r.fulfill(json(file(`${ev}_burned_${b}h.geojson`)));
    return r.fulfill(json(file(`${ev}_${a}h.geojson`)));
  });
  await page.route('**/api/notices**', r => r.fulfill(json({ items: [] })));
  await page.route('**/api/hotspots**', r => r.fulfill(json({ items: [], freshness: { source: 'nasa-firms', fetched_at: new Date().toISOString(), age_seconds: 1, stale: null } })));
}

type Tw = { __twMap: { getPaintProperty(id: string, p: string): unknown; getStyle(): { transition?: { duration?: number } }; getSource(id: string): { serialize(): { data: { features: Array<{ properties: { band?: number } }> } } } } };
const paint = (page: Page, id: string, prop: string) => page.evaluate(([i, p]) => (window as unknown as Partial<Tw>).__twMap?.getPaintProperty(i, p), [id, prop]);
const reading = (page: Page) => page.locator('#insp');

test.describe('Spread outlook on a desk (control room)', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }); await signedInAs(page, 'incident_commander', 'Lead Rao'); await mock(page); });

  test('reads as a ranking: the direction, three bands in words, what is in the way, and no time or chance words', async ({ page }) => {
    await page.goto('/ops/outlook');
    await expect(page.getByRole('heading', { level: 1, name: 'Spread outlook' })).toBeVisible();
    await expect(reading(page).getByRole('heading', { level: 2 })).toHaveText('More likely toward the north-west');
    await expect(reading(page)).toContainText('Next 1 to 2 days');
    await expect(reading(page)).toContainText('Archived fire · replay · detected');
    const bands = reading(page).getByRole('table', { name: 'Three bands, ranked' });
    for (const [word, km] of [['Most likely', '6.7'], ['Likely', '13.3'], ['Possible', '26.6']]) await expect(bands.getByRole('row').filter({ hasText: word }).filter({ hasText: `${km} km²` })).toHaveCount(1);
    await expect(reading(page)).toContainText('Bommaganahalli lies in the lowest band, 2.8 km south of the fire.');
    await expect(reading(page)).toContainText('About 850 people live in the top band');
    const text = (await reading(page).innerText()).toLowerCase();
    for (const word of ['hour', 'minutes', 'arrive', 'probability', 'chance of']) expect(text, `reading must not say "${word}"`).not.toContain(word);
    await expect(page.locator('main#stage').getByText(/\d+\s?%/)).toHaveCount(0);   // nothing on the map screen is drawn as a percentage
    // the old views are gone: no satellite, no dark terrain, no heat picture
    await expect(page.getByRole('radio', { name: 'Satellite' })).toHaveCount(0);
    await expect(page.getByLabel('Band outlines')).toHaveCount(0);
  });

  test('all three bands appear at once: one source with bands 1, 2 and 3, painted on load, no slow transition', async ({ page }) => {
    await page.goto('/ops/outlook');
    await expect.poll(async () => page.evaluate(() => {
      const m = (window as unknown as Partial<Tw>).__twMap; const src = m?.getSource('bands'); const data = src?.serialize().data;
      return data ? [...new Set(data.features.map(f => f.properties.band))].sort().join(',') : '';
    }), { timeout: 15_000 }).toBe('1,2,3');
    expect(await paint(page, 't-b-tint', 'fill-opacity')).toBeGreaterThan(0);   // 2D sheet: tint of every band at once (3D: band-fill)
    expect(await paint(page, 't-b-fill', 'fill-opacity')).toBe(1);
    const t = await page.evaluate(() => (window as unknown as Tw).__twMap.getStyle().transition?.duration);
    expect(t === undefined || t <= 450).toBe(true);   // MapLibre's default is 300 ms; nothing sets a longer one
    // not drawn one after the other: no band layer is paint-driven by a timer, the bands are one feature collection set once
    expect(await paint(page, 't-burn', 'fill-opacity')).toBe(0);
  });

  test('"What burned, 48 h after" is a toggle: off at first, it draws the burned area, adds a key row and the check line for this fire', async ({ page }) => {
    await page.goto('/ops/outlook');
    const toggle = reading(page).getByRole('button', { name: 'What burned, 48 h after' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#checkLine')).toContainText('On all 244 test fires of 2025 the top band held 75 % of what burned (median). Turn on to check this fire.');
    await expect(page.locator('#legend')).not.toContainText('Burned');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#checkLine')).toContainText('It burned 6.2 km². The top band (6.7 km²) held 79 % of it, and 74 % of the band burned.');
    await expect(page.locator('#legend')).toContainText('Burned48 h after');
    await expect.poll(() => paint(page, 't-burn', 'fill-opacity')).toBe(0.9);
    await toggle.click();
    await expect.poll(() => paint(page, 't-burn', 'fill-opacity')).toBe(0);
  });

  test('says the control room note, and the key says a ranking, not a chance or a time', async ({ page }) => {
    await page.goto('/ops/outlook');
    await expect(reading(page).locator('.note')).toHaveText("Shown to the control room only. A range officer's phone never shows spread outlines: a drawn edge can be read as safe ground.");
    await expect(page.locator('#legend')).toContainText('Spread outlook · a ranking');
    await expect(page.locator('#legend')).toContainText('Not a chance, a time, or an edge the fire stops at.');
    await expect(page.locator('#legend')).toContainText('Detected');
    await expect(page.locator('#ctx .chips')).toContainText('replay run');
    await expect(page.locator('#ctx .chips .replay')).toContainText('REPLAY');
    await expect(page.locator('#ctx .meta')).toContainText('replay only, the live outlook is not running');
  });

  test('another fire is chosen in the context bar; the reading, the key and the section follow, and "What burned" starts off again', async ({ page }) => {
    await page.goto('/ops/outlook');
    await reading(page).getByRole('button', { name: 'What burned, 48 h after' }).click();
    await page.getByRole('combobox', { name: 'Fire' }).selectOption({ index: 3 });
    await expect(reading(page).getByRole('heading', { level: 2 })).toHaveText('More likely toward the south');
    await expect(reading(page).getByRole('button', { name: 'What burned, 48 h after' })).toHaveAttribute('aria-pressed', 'false');
    await expect(reading(page)).toContainText('Chhuipani lies in the top band');
    await expect(page.locator('#ctx .meta')).toContainText('Chhuipani');
  });

  test('the ground section is drawn along the main direction with the band skin', async ({ page }) => {
    await page.goto('/ops/outlook');
    await expect(page.locator('.prof-h')).toContainText('X–X′ along the main direction', { timeout: 15_000 });
    await expect(page.locator('.prof[data-ready="true"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.prof .sp')).toContainText('height ×');
    await expect(page.locator('.prof svg.cut use, .prof svg.cut path[fill^="url(#sp-band"]').first()).toBeAttached();
  });

  test('a run that is missing or fails says so and shows nothing in its place', async ({ page }) => {
    await page.unroute('**/api/fire-spread/**');
    await page.route('**/api/fire-spread/runs/latest', r => r.fulfill(json({ detail: 'none' }, 404)));
    await page.goto('/ops/outlook');
    await expect(reading(page).getByRole('heading', { level: 2 })).toHaveText('No spread outlook is available yet');
    await expect(reading(page).getByRole('button', { name: 'What burned, 48 h after' })).toHaveCount(0);
  });

  test('the old what-if address lands on the outlook', async ({ page }) => {
    await page.goto('/app/whatif');
    await expect(page).toHaveURL(/\/ops\/outlook$/);
    await expect(reading(page).getByRole('heading', { level: 2 })).toHaveText('More likely toward the north-west');
  });
});

test.describe('Spread outlook: who can reach it', () => {
  test('a range officer has no route to it: not in the phone tabs, and opening the address shows no outline and asks for nothing', async ({ page }) => {
    const calls: string[] = [];
    await signedInAs(page, 'field_crew', 'Officer Rao'); await mock(page, calls);
    await page.route('**/api/ranger/assignments', r => r.fulfill(json({ items: [] })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/forecast');
    await expect(page.getByRole('navigation').getByRole('link', { name: /Spread outlook/ })).toHaveCount(0);
    await page.goto('/ops/outlook');
    await expect(page.getByRole('heading', { name: 'Spread outlook' })).toHaveCount(0);
    await expect(page.locator('.note')).toHaveCount(0);
    expect(calls).toEqual([]);   // the run files are never requested for a range officer
  });
});

for (const mode of ['day', 'night', 'sun'] as Mode[]) {
  for (const [name, size] of [['desk', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
    test(`axe: no serious or critical problem in ${mode} on the ${name}, with "What burned" off and on`, async ({ page }) => {
      await inMode(page, mode);
      await signedInAs(page, 'control_room_operator', 'Desk Rao'); await mock(page);
      await page.setViewportSize(size);
      await page.goto('/ops/outlook');
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      await expect(reading(page).getByRole('heading', { level: 2 })).toHaveText('More likely toward the north-west');
      const serious = async () => (await new AxeBuilder({ page }).analyze()).violations.filter(v => v.impact === 'critical' || v.impact === 'serious').map(v => `${v.id}: ${v.nodes[0]?.html.slice(0, 140)}`);
      expect(await serious()).toEqual([]);
      if (name === 'phone') await page.getByRole('button', { name: 'Show more of the reading' }).click();
      await reading(page).getByRole('button', { name: 'What burned, 48 h after' }).click();
      await expect(page.locator('#checkLine')).toContainText('It burned 6.2 km²');
      expect(await serious()).toEqual([]);
      await page.waitForTimeout(1500);
      await page.screenshot(shot(`spread-${name}-${mode}`));
    });
  }
}

test.describe('Spread outlook with a live run (control room)', () => {
  test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: 1440, height: 900 }); await signedInAs(page, 'incident_commander', 'Lead Rao'); });
  // the shipped replay fires reshaped as a live run: what the job posts has no burned file and no per-fire check
  const liveRun = (fires: unknown[], at = new Date().toISOString()) => ({ ...events, mode: 'live', at, fires, skill });
  const asLive = events.fires.map((f: { horizons: Record<string, object> }) => ({ ...f, check: undefined, degraded: ['sentinel2'], horizons: { '48': { ...f.horizons['48'], burned_file: undefined } } }));
  async function live(page: Page, run: object) {
    await mock(page);
    await page.route(/\/api\/fire-spread\/runs\/latest/, r => r.fulfill(json(r.request().url().includes('mode=replay') ? { ...events, skill } : run)));
  }

  test('an active fire is marked live, with no burned toggle, and the examples are one press away', async ({ page }) => {
    await live(page, liveRun(asLive)); await page.goto('/ops/outlook');
    await expect(reading(page)).toContainText('Active fire · detected');
    await expect(reading(page)).toContainText('must check before acting on it');
    await expect(reading(page)).toContainText('ranked without it');
    await expect(reading(page)).toContainText('likely to do worse');
    await expect(page.locator('#ctx .chips')).toContainText('live run');
    await expect(page.locator('#ctx .chips .replay')).toHaveCount(0);
    await expect(reading(page).getByRole('button', { name: 'What burned, 48 h after' })).toHaveCount(0);
    await reading(page).getByRole('button', { name: 'Show archived examples' }).click();
    await expect(page.locator('#ctx .chips .replay')).toContainText('REPLAY');
    await expect(reading(page)).not.toContainText('likely to do worse');
    await reading(page).getByRole('button', { name: 'Back to active fires' }).click();
    await expect(page.locator('#ctx .chips')).toContainText('live run');
  });

  test('no active fire says so without calling it all clear', async ({ page }) => {
    await live(page, liveRun([])); await page.goto('/ops/outlook');
    await expect(reading(page)).toContainText('No active fire in your area needs an outlook');
    await expect(reading(page)).toContainText('This is not an all-clear');
    await expect(page.getByText('No fire is ranked, so there is no section to draw')).toBeVisible();
    await expect(page.getByText('No run is loaded')).toHaveCount(0);
    await reading(page).getByRole('button', { name: 'Show archived examples' }).click();
    await expect(page.locator('#ctx .chips .replay')).toContainText('REPLAY');
  });

  test('an old live run is marked old', async ({ page }) => {
    await live(page, liveRun(asLive, '2026-01-01T00:00:00Z')); await page.goto('/ops/outlook');
    await expect(page.locator('#ctx .chips')).toContainText('old run');
    await expect(page.getByText('No newer run has arrived.')).toBeVisible();
  });
});
