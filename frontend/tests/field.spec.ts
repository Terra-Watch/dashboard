import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { inMode, json, signedInAs } from './helpers';

const TASKS = [
  { assignment_id: 11, incident_id: 41, status: 'assigned', source: 'citizen', size: 'unknown', notes: 'Smoke on the ridge', latitude: 20.31, longitude: 85.82 },
  { assignment_id: 12, incident_id: 42, status: 'accepted', source: 'citizen', size: 'small', notes: 'Flames seen', latitude: 20.4, longitude: 85.9 },
];

const inIndia = (plus: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(Date.now() + plus * 86_400_000));
const ME = { latitude: 20.3, longitude: 85.8 };
const look = (cell: number, lat: number, lon: number, name: string) => ({ cell_id: cell, lat, lon, chance: 0.5, place: { name, kind: 'village', km: 1, from_place: null }, inside: null });
const FORECAST = { mode: 'live', issued_at: new Date().toISOString(), levels: [], actions: [], label: 'test', model: {}, week_of_year: 50, summary: {}, areas_scored: 1, scope: 'all', note: '',
  areas: [{ id: 1, name: 'near Chhuipani', state: 'OD', lat: 20.3, lon: 85.8, bbox: [85.75, 20.25, 85.85, 20.35], cells: 20, chance: 0.5, expected_fires: 1, usual_fires: null, usual_chance: null, level: 'high', reliable: true,
    look: [look(1, 20.3, 85.8, 'Chhuipani'), look(2, 20.52, 85.9, 'Bhaliapada')] }] };
/** Satellite heat 2.0 km from ME at 249 degrees (west-south-west): from lib geo `destination(ME, 249, 2)`. */
const HEAT = { lat: 20.29355, lon: 85.7821 };
/** What Around me asks for. `context` is null on the desk (no position). */
async function aroundMocks(page: import('@playwright/test').Page, context: import('@playwright/test').BrowserContext | null, opts: { fires?: boolean; stations?: boolean } = {}) {
  const iso = new Date().toISOString();
  const fire = { id: 'near000001', lat: HEAT.lat, lon: HEAT.lon, bbox: [HEAT.lon, HEAT.lat, HEAT.lon, HEAT.lat], first_seen: iso, last_seen: iso, age_h: 1, n_det: 12, n_passes: 1, area_km2: 1, frp_sum: 10, status: 'growing', kind: 'likely', grew_toward: null, grew_deg: null, passes: [], places: [],
    nearest: { name: 'Nearpur', kind: 'village', lat: HEAT.lat, lon: HEAT.lon, km: 1, bearing: 'N', on_side: false }, multi: true, tasked: false, attention: 5 };
  await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: TASKS })));
  await page.route('**/api/fires?**', route => route.fulfill(json({ generated_at: iso, window_h: 96, counts: {}, items: opts.fires === false ? [] : [fire] })));
  await page.route('**/api/area-forecast/dates', route => route.fulfill(json({ dates: [inIndia(0)], latest: inIndia(0), mode: 'live' })));
  await page.route(/\/api\/area-forecast\/\d{4}-\d{2}-\d{2}$/, route => route.fulfill(json({ ...FORECAST, date: route.request().url().split('/').pop() })));
  await page.route('**/api/weather/context**', route => route.fulfill(json({ wind_speed_ms: 3.2, wind_dir_deg: 225, valid_time: iso, freshness: { age_seconds: 600, stale: false } })));
  await page.route('**/api/hotspots/near-task/**', route => route.fulfill(json({ items: [], radius_km: 10 })));
  await page.route('**/api/notices**', route => route.fulfill(json({ items: [] })));
  if (opts.stations) await page.route('**/api/stations**', route => route.fulfill(json({ label: 'x', items: [
    { id: 5, node_id: 5, name: 'Ridge 874', latitude: 20.26, longitude: 85.74, state: 'OD', expected_interval_s: 900, notes: '', status: 'offline', age_s: 20000, last_heard: null, temp_c: null, humidity_pct: null, pm25: null, pm10: null, battery_mv: null, rssi: null, snr: null, hops: null, pm25_normal: null, pm25_vs_normal: null, last_sound: null, heard: null, statement: { key: 'silent', params: { age_s: 20000 }, tone: 'gap' } }] })));
  if (context) { await context.grantPermissions(['geolocation']); await context.setGeolocation(ME); }
}

test.describe('Range Officer', () => {
  test.beforeEach(async ({ page }) => {
    await signedInAs(page, 'field_crew', 'Officer Rao');
    await page.route('**/api/notices**', route => route.fulfill(json({ items: [] })));
    await page.route('**/api/public/contacts', route => route.fulfill(json({ configured: false, items: [] })));
  });

  test('signed-out visitors are sent to sign in and then back', async ({ page }) => {
    await page.addInitScript(() => localStorage.clear());
    await page.goto('/field/tasks');
    await expect(page).toHaveURL(/\/login\?next=%2Ffield%2Ftasks/);
  });

  test('citizens cannot use the field area', async ({ page }) => {
    await signedInAs(page, 'citizen');
    await page.goto('/field/tasks');
    await expect(page.getByRole('heading', { name: 'This area is for Range Officers.' })).toBeVisible();
  });

  test('the phone bar has five flat tabs with Around me current and Record third', async ({ page }) => {
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: TASKS })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(nav.getByRole('link')).toHaveCount(5);
    expect((await nav.getByRole('link').allInnerTexts()).map(x => x.trim())).toEqual(['Around me', 'Forecast', 'Record', 'Stations', 'More']);
    await expect(nav.getByRole('link', { name: 'Around me' })).toHaveAttribute('aria-current', 'page');
  });

  test('without a tap the most urgent thing is first: a task waiting for an answer, however far; then rows nearest first with distance and compass point', async ({ page, context }) => {
    await aroundMocks(page, context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    const read = page.locator('#insp');
    await expect(read.locator('h2.ttl')).toHaveText('Incident 41');          // the waiting task, chosen without a tap
    await expect(read.locator('.bearing')).toHaveCount(0);                    // no position yet: nothing is measured
    await expect(read).toContainText('Tap Locate to measure from where you are.');
    await page.getByRole('button', { name: 'Locate' }).click();
    await expect(read.locator('.bearing')).toBeVisible();
    await expect(read.locator('h2.ttl')).toHaveText('Incident 41');
    const rows = read.locator('.rows .row');
    await expect(rows.nth(0)).toContainText('Chhuipani');                      // the place to look the officer stands in: 0 km, "You are in it"
    await expect(rows.nth(0)).toContainText('You are in it');
    await expect(rows.nth(1)).toContainText('Satellite heat near Nearpur');   // then the heat at 2.0 km, then the task at 2.4 km
    await expect(rows.nth(1)).toContainText('2.0 km');
    await expect(rows.nth(1)).toContainText('satellite heat, not confirmed');
    await expect(rows.nth(1).locator('.rt')).toContainText('W');
    await expect(rows.nth(2)).toContainText('Incident 41');
    await expect(read).toContainText('Spread outlines are never shown here.');
  });

  test('the bearing card says 2.0 km and "west · 249°" for satellite heat, a straight line and not a route', async ({ page, context }) => {
    await aroundMocks(page, context);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    await page.getByRole('button', { name: 'Locate' }).click();
    await page.locator('#insp .rows .row', { hasText: 'Satellite heat near Nearpur' }).click();
    const read = page.locator('#insp');
    await expect(read.locator('.eye')).toContainText('Not confirmed by a person');
    await expect(read.locator('h2.ttl')).toContainText('Satellite heat, ');
    await expect(read.locator('.bearing .d')).toHaveText('2.0 km');
    await expect(read.locator('.bearing .s')).toHaveText('west · 249°');
    await expect(read.locator('.bearing .s2')).toContainText('Straight line, not a route');
    await expect(read.getByRole('link', { name: 'Go and check' })).toHaveAttribute('href', /^geo:20\.29\d+,85\.78\d+/);
    await expect(read).toContainText('Wind now: SW, 3.2 m/s, 10 min ago');
    await expect(read.getByRole('button', { name: 'Seen it, no fire' })).toBeVisible();
  });

  test('the officer can mark a satellite heat "Not a forest fire" (the fire mark endpoint) and sees the nearest official disaster alerts', async ({ page, context }) => {
    await aroundMocks(page, context);
    const marks: unknown[] = [];
    await page.route('**/api/fires/near000001/mark', route => { marks.push(JSON.parse(route.request().postData() ?? '{}')); return route.fulfill(json({ fire: 'near000001', status: 'not_forest_fire' })); });
    await page.route('**/api/ops/events/news', route => route.fulfill(json({ items: [
      { id: 'far', type: 'flood', title: 'Flood far away', level: 'Orange', started: '2026-12-10', updated: '2026-12-11', lat: 26.2, lon: 91.7, url: 'https://example.test/far' },
      { id: 'near', type: 'cyclone', title: 'Cyclone near the coast', level: 'Red', started: '2026-12-10', updated: '2026-12-11', lat: 20.5, lon: 85.9, url: 'https://example.test/near' }], partial: false })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    await page.getByRole('button', { name: 'Locate' }).click();
    const read = page.locator('#insp');
    await expect(read.getByRole('region', { name: 'Disaster alerts nearest to you' })).toBeVisible();
    await expect(read.locator('.cz-item h4').first()).toHaveText('Cyclone near the coast');   // nearest first
    await page.locator('#insp .rows .row', { hasText: 'Satellite heat near Nearpur' }).click();
    await read.getByRole('button', { name: 'Not a forest fire' }).click();
    await expect(read.getByRole('status').filter({ hasText: 'Marked as not a forest fire' })).toBeVisible();
    expect(marks).toEqual([{ status: 'not_forest_fire', note: '' }]);
  });

  test('"You are in it" shows for a place to look under 5.5 km away, and a distance for the others', async ({ page, context }) => {
    await aroundMocks(page, context, { fires: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    await page.getByRole('button', { name: 'Locate' }).click();
    const inIt = page.locator('#insp .rows .row', { hasText: 'Chhuipani' });
    await expect(inIt).toContainText('You are in it');
    await expect(inIt).toContainText('place to look');
    const far = page.locator('#insp .rows .row', { hasText: 'Bhaliapada' });
    await expect(far).toContainText(/\d\d km/);
    await expect(far).not.toContainText('You are in it');
    await expect(far.locator('.rt svg.brg')).toBeVisible();                       // the bearing arrow
  });

  test('without a position the rows keep their order and show no bearing', async ({ page, context }) => {
    await aroundMocks(page, context, { fires: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    await expect(page.locator('#insp .rows .row').first()).toBeVisible();
    await expect(page.locator('#insp .rows .row .rt b')).toHaveCount(0);
    await expect(page.locator('#insp .rows')).not.toContainText(/\d km/);
  });

  test('stations to check are listed as prompts, and a silent one is a gap, not quiet', async ({ page, context }) => {
    await aroundMocks(page, context, { fires: false, stations: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    await page.locator('#insp .rows .row', { hasText: 'Ridge 874' }).click();
    await expect(page.locator('#insp .eye')).toHaveText('Station, illustrative');
    await expect(page.locator('#insp')).toContainText('A silent station is a gap in what is watched, not quiet.');
  });

  test('a new task can be accepted, or declined only with a reason', async ({ page }) => {
    const calls: unknown[] = [];
    let tasks = TASKS;
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: tasks })));
    await page.route('**/api/ranger/assignments/11/decision', route => { calls.push(JSON.parse(route.request().postData() ?? '{}')); tasks = tasks.map(t => t.assignment_id === 11 ? { ...t, status: 'accepted' } : t); return route.fulfill(json({ assignment: {} })); });
    await page.route('**/api/ranger/assignments/11/verifications', route => route.fulfill(json({ items: [] })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks/11');
    await page.getByRole('button', { name: 'Decline' }).click();
    const decline = page.getByRole('button', { name: 'Decline task' });
    await expect(decline).toBeDisabled();
    await page.getByLabel('Reason').fill('Off duty until Monday');
    await expect(decline).toBeEnabled();
    await page.getByRole('button', { name: 'Keep it' }).click();
    await page.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect.poll(() => calls).toEqual([{ decision: 'accepted' }]);
    await expect(page.getByRole('button', { name: 'Add what you saw' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add a photo' })).toBeVisible();
  });

  test('declining sends the reason and ends the task view', async ({ page }) => {
    const calls: unknown[] = [];
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: TASKS })));
    await page.route('**/api/ranger/assignments/11/decision', route => { calls.push(JSON.parse(route.request().postData() ?? '{}')); return route.fulfill(json({ assignment: {} })); });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks/11');
    await page.getByRole('button', { name: 'Decline' }).click();
    await page.getByLabel('Reason').fill('Off duty until Monday');
    await page.getByRole('button', { name: 'Decline task' }).click();
    await expect(page.getByText('You declined this task. The Control Room has been told.')).toBeVisible();
    expect(calls).toEqual([{ decision: 'declined', reason: 'Off duty until Monday' }]);
    await page.getByRole('button', { name: 'Back to Around me' }).click();
    await expect(page).toHaveURL(/\/field\/tasks$/);
  });

  test('observations need an outcome and words, are saved with a retry key, and finishing needs one', async ({ page }) => {
    const bodies: Array<Record<string, unknown>> = []; const completes: string[] = [];
    let observations: unknown[] = [];
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: TASKS })));
    await page.route('**/api/ranger/assignments/12/verifications', route => route.fulfill(json({ items: observations })));
    await page.route('**/api/ranger/assignments/12/verification', route => { const body = JSON.parse(route.request().postData() ?? '{}'); bodies.push(body); observations = [{ id: 1, outcome: body.outcome, notes: body.notes, observed_at: body.observed_at }]; return route.fulfill(json({ verification: { id: 1 } }, 201)); });
    await page.route('**/api/ranger/assignments/12/complete', route => { completes.push('x'); return route.fulfill(json({ assignment: {} })); });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks/12');
    const finish = page.getByRole('button', { name: 'Finish field work' });
    await expect(finish).toBeDisabled();
    await page.getByRole('button', { name: 'Add what you saw' }).click();
    const save = page.getByRole('button', { name: 'Save observation' });
    await expect(save).toBeDisabled();
    await page.getByRole('radio', { name: 'Fire confirmed' }).check();
    await page.getByLabel('What you saw').fill('Flames on the east slope, wind from the west');
    await save.click();
    await expect(page.getByText('Saved and sent to the Control Room.')).toBeVisible();
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ outcome: 'confirmed', notes: 'Flames on the east slope, wind from the west' });
    expect(String(bodies[0].idempotency_key)).toHaveLength(36);
    await expect(page.getByRole('list').filter({ hasText: 'Flames on the east slope' })).toBeVisible();
    await expect(finish).toBeEnabled();
    await finish.click();
    await expect(page.getByText('Field work is complete. The Control Room has been told.')).toBeVisible();
    expect(completes).toHaveLength(1);
  });

  test('offline, an observation is kept on the phone and the officer is told so', async ({ page }) => {
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: TASKS })));
    await page.route('**/api/ranger/assignments/12/verifications', route => route.fulfill(json({ items: [] })));
    await page.route('**/api/ranger/assignments/12/verification', route => route.abort('internetdisconnected'));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks/12');
    await page.getByRole('button', { name: 'Add what you saw' }).click();
    await page.getByRole('radio', { name: 'Could not tell' }).check();
    await page.getByLabel('What you saw').fill('Heavy haze, cannot tell');
    await page.getByRole('button', { name: 'Save observation' }).click();
    await expect(page.getByText('Saved on this phone. It will be sent when you have signal.')).toBeVisible();
    const queued = await page.evaluate(() => JSON.parse(localStorage.getItem('resq_offline_queue') ?? '[]'));
    expect(queued).toHaveLength(1);
    expect(queued[0].path).toBe('/api/ranger/assignments/12/verification');
  });

  test('Me shows who you are and what is waiting to send; the notices have their own tab', async ({ page }) => {
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: [] })));
    await page.route('**/api/auth/me', route => route.fulfill(json({ id: 7, name: 'Officer Rao', email: 'person@example.test', role: 'field_crew', home_state: 'OD', scopes: ['OD'], communities: ['Similipal test community'] })));
    await page.route('**/api/notices**', route => route.fulfill(json({ items: [{ id: 1, title: 'Smoke advisory', body: 'Avoid the ridge road.', severity: 'advisory', expires_at: '2030-01-01T00:00:00Z', published_at: '2026-10-16T05:30:00Z' }] })));
    await page.goto('/field/me');
    await expect(page.getByText('Everything has been sent.')).toBeVisible();
    await expect(page.getByText('person@example.test')).toBeVisible();
    await expect(page.getByText('Range Officer', { exact: true })).toBeVisible();
    await expect(page.getByText('Similipal test community')).toBeVisible();
    await expect(page.getByRole('main').getByRole('button', { name: 'Sign out' })).toBeVisible();
    await page.goto('/field/notices');
    await expect(page.getByText('Avoid the ridge road.')).toBeVisible();
  });

  test('More keeps the offline map control: the base map can be saved on the phone (the 92 MB elevation file is not part of it)', async ({ page }) => {
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: [] })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/more');
    await expect(page.getByRole('heading', { name: 'Map on this phone' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save map for offline' })).toBeVisible();
  });

  test('a task shows the satellite signals near it as not confirmed', async ({ page, context }) => {
    await aroundMocks(page, context, { fires: false });
    await page.route('**/api/hotspots/near-task/11**', route => route.fulfill(json({ items: [{ id: 1, latitude: 20.32, longitude: 85.83, acq_datetime: new Date().toISOString(), age_minutes: 30, distance_km: 2 }], radius_km: 10 })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks/11');
    await expect(page.getByText('1 satellite signals within 10 km. They are not confirmed.')).toBeVisible();
    await expect(page.getByText('Smoke on the ridge')).toBeVisible();
  });

  test('Capture works without a task: a report with a place goes to the Control Room', async ({ page, context }) => {
    const sent: Array<Record<string, unknown>> = [];
    await context.grantPermissions(['geolocation']); await context.setGeolocation({ latitude: 20.3, longitude: 85.8 });
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: [] })));
    await page.route('**/api/ranger/reports', route => { sent.push(JSON.parse(route.request().postData() ?? '{}')); return route.fulfill(json({ id: 77, status: 'reported' }, 201)); });
    await page.route('**/api/ranger/reports/77/evidence', route => route.fulfill(json({ evidence: { id: 1 } }, 201)));
    await page.goto('/field/capture');
    await expect(page.getByText('Report something you found. It does not need a task.')).toBeVisible();
    const send = page.getByRole('button', { name: 'Send to the Control Room' });
    await page.getByLabel('What you saw').fill('Smoke rising behind the ridge');
    await expect(send).toBeDisabled();                                        // no place yet
    await page.getByRole('button', { name: 'Show distance from me' }).click();
    await expect(send).toBeEnabled();
    await send.click();
    await expect(page.getByText('Received by the Control Room. Reference #77')).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ notes: 'Smoke rising behind the ridge', size: 'unknown', latitude: 20.3, longitude: 85.8 });
    expect(String(sent[0].client_key).length).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole('button', { name: 'Take or choose a photo' })).toBeVisible();   // a photo can now be added to this report
  });

  test('with a task, Capture offers both: for my task, or a new report', async ({ page }) => {
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: TASKS })));
    await page.route('**/api/ranger/assignments/12/verifications', route => route.fulfill(json({ items: [] })));
    await page.goto('/field/capture');
    await expect(page.getByRole('heading', { name: 'Record what you find' })).toBeVisible();
    await page.getByRole('tab', { name: 'New report' }).click();
    await expect(page.getByRole('button', { name: 'Send to the Control Room' })).toBeVisible();
    await page.getByRole('tab', { name: 'For my task' }).click();
    await expect(page.getByRole('heading', { name: 'Record what you find' })).toBeVisible();
  });

  test('on a phone the tab bar is 60 px, flat, and Record is exactly in the middle', async ({ page }) => {
    await page.route('**/api/ranger/assignments', route => route.fulfill(json({ items: [] })));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/tasks');
    const nav = page.getByRole('navigation', { name: 'Sections' });
    await expect(nav).toBeVisible();
    const bar = await nav.boundingBox();
    expect(bar!.height).toBe(60);
    expect(bar!.y + bar!.height).toBe(844);
    const box = await nav.getByRole('link', { name: 'Record' }).boundingBox();
    expect(box).not.toBeNull();
    expect(Math.abs(box!.x + box!.width / 2 - 390 / 2)).toBeLessThan(2);
    const round = await nav.evaluate(el => [...el.querySelectorAll('*')].filter(n => parseFloat(getComputedStyle(n).borderTopLeftRadius) > 3 || getComputedStyle(n).borderTopLeftRadius.includes('%')).length);
    expect(round).toBe(0);                                                    // no pill, no raised round button
  });

  test('the old address /field/map lands on Around me; the map is the 2D sheet on a phone and has no spread outline layer', async ({ page, context }) => {
    await aroundMocks(page, context);
    await page.addInitScript(() => localStorage.removeItem('tw_view'));        // the person has not chosen: the phone's default applies
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/field/map');
    await expect(page).toHaveURL(/\/field\/tasks$/);
    const map = page.locator('[data-testid="map"]');
    await expect(map).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
    await expect(map).toHaveAttribute('data-view', '2d');
    for (const [id, prop] of [['band-fill', 'fill-opacity'], ['band-pat', 'fill-opacity'], ['band-edge', 'line-opacity'], ['burned-pat', 'fill-opacity'], ['start', 'fill-opacity'], ['t-b-fill', 'fill-opacity'], ['t-burn', 'fill-opacity']] as const)
      expect(await page.evaluate(([i, p]) => (window as unknown as { __twMap: { getPaintProperty(a: string, b: string): unknown } }).__twMap.getPaintProperty(i, p), [id, prop]), `${id} is not drawn`).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __twMap: { getSource(a: string): { serialize(): { data: { features: unknown[] } } } } }).__twMap.getSource('bands').serialize().data.features.length)).toBe(0);
    await expect(page.locator('body')).not.toContainText(/spread outlook/i);
    await expect(page.locator('.brg-ring')).toHaveCount(0);                    // the ring appears with the position, not before
    await page.getByRole('button', { name: 'Locate' }).click();
    await expect(page.locator('.brg-ring svg')).toBeVisible();
    await expect(page.locator('.me')).toBeVisible();
  });

  test('the control room desk has Around me too: the same things, no bearings, no actions', async ({ page }) => {
    await signedInAs(page, 'control_room_operator', 'Desk Rao');
    await aroundMocks(page, null, { fires: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/ops/around');
    await expect(page.getByRole('heading', { level: 1, name: 'Around me' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Around me' })).toHaveAttribute('aria-current', 'page');
    const read = page.locator('#insp');
    await expect(read.locator('h2.ttl')).toContainText('Satellite heat, ');
    await expect(read).toContainText('Bearings appear on a phone, from your position when you tap Locate.');
    await expect(read.locator('.bearing')).toHaveCount(0);
    await expect(read.getByRole('link', { name: 'Go and check' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Locate' })).toHaveCount(0);
    await expect(read).toContainText('Spread outlines are never shown here.');
  });

  for (const mode of ['day', 'night', 'sun'] as const) {
    test(`no serious accessibility violations (${mode}, phone 390x844)`, async ({ page, context }) => {
      await inMode(page, mode);
      await aroundMocks(page, context, { stations: true });
      await page.route('**/api/ranger/assignments/12/verifications', route => route.fulfill(json({ items: [] })));
      await page.setViewportSize({ width: 390, height: 844 });
      for (const path of ['/field/tasks', '/field/tasks/12', '/field/tasks/11', '/field/capture', '/field/me']) {
        await page.goto(path); await page.waitForTimeout(500);
        if (path === '/field/tasks') { await page.getByRole('button', { name: 'Locate' }).click(); await page.waitForTimeout(300); await page.getByRole('button', { name: 'Show more of the reading' }).click(); await page.waitForTimeout(400); }
        const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
        expect(result.violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${path} ${v.id}: ${v.nodes[0]?.html.slice(0, 100)}`)).toEqual([]);
      }
    });
  }
});
