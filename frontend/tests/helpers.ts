import type { Page } from '@playwright/test';

export const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

/** Hermetic by default, plus the calls the shell makes on every screen (rail badges, unread count). Context routes: a test's own page.route always overrides them, whatever the order. */
export async function hermetic(page: Page) {
  // The desk opens the map in 3D; software rendering of terrain makes every other screen test slow, so they start in the 2D sheet. The map spec asks for 3D with desk3d().
  await page.addInitScript(() => { try { if (!localStorage.getItem('tw_view')) localStorage.setItem('tw_view', '2d'); } catch { /* storage off */ } });
  // A call no test mocked fails like an unreachable server instead of reaching a backend that may be running on this machine (a real 401 would end the test's session).
  await page.context().route('**/api/**', route => route.abort('connectionrefused'));
  // The shell asks for the rail badges (queue count, stations to check) and the unread count on every screen. These defaults keep an unmocked call from ending the test's session;
  // these are context routes, which a test's own page.route always overrides, whatever the order.
  await page.context().route('**/api/inbox', route => route.fulfill(json({ items: [], unread: 0 })));
  await page.context().route('**/api/stations', route => route.fulfill(json({ label: 'test', items: [] })));
  await page.context().route('**/api/control-room/assignments', route => route.fulfill(json({ items: [] })));
  await page.context().route(/\/api\/hotspots\?since_hours=24$/, route => route.fulfill(json({ items: [] })));
  await page.context().route('**/api/incidents', route => route.fulfill(json([])));
  await page.context().route('**/api/ops/settings', route => route.fulfill(json({ corroboration: null, exposure_radii_km: null, feed_stale_minutes: null, scenario_enabled: false })));
  await page.context().route('**/api/community/list', route => route.fulfill(json({ items: [] })));
}

export async function signedInAs(page: Page, role: string, name = 'Test Person') {
  await page.addInitScript(({ role, name }) => {
    localStorage.setItem('resq_token', 'browser-test-token');
    localStorage.setItem('resq_user', JSON.stringify({ id: 7, name, email: 'person@example.test', role }));
  }, { role, name });
  await hermetic(page);
}

export const COMMUNITIES = [
  { slug: 'similipal', name: 'Similipal test community', forest_name: 'Similipal Reserve', area: 'Mayurbhanj, Odisha', state: 'OD', latitude: 21.8, longitude: 86.3, radius_km: 10 },
  { slug: 'bolampatti', name: 'Bolampatti forest community', forest_name: 'Bolampatti Block I Reserved Forest', area: 'Coimbatore South, Tamil Nadu', state: 'TN', latitude: 10.90158, longitude: 76.90577, radius_km: 10 },
];
/** The list of communities every staff screen asks for. */
export async function mockCommunities(page: import('@playwright/test').Page) {
  await page.route('**/api/community/list', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: COMMUNITIES }) }));
}

export type Mode = 'day' | 'night' | 'sun';
/** Sets the light mode before the page loads. Sunlight is not a media query, so it is stored the way the theme menu stores it. */
export async function inMode(page: Page, mode: Mode) {
  await page.emulateMedia({ colorScheme: mode === 'night' ? 'dark' : 'light' });
  await page.addInitScript(m => localStorage.setItem('tw_theme', m), mode);
}

/** Opens the map the way a person on a desk first sees it: 3D (the first load only, so a later choice is kept on reload). */
export async function desk3d(page: Page) {
  await page.addInitScript(() => { if (!sessionStorage.getItem('desk3d')) { localStorage.removeItem('tw_view'); sessionStorage.setItem('desk3d', '1'); } });
}
