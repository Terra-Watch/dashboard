import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILT, GATED_NAV, NAV, PHONE_TABS_CONTROL_ROOM, activeItem, homePath, navFor, phoneTabs, productRole, profilePath, roleOfPath } from '../src/ui/nav.ts';
import { resources } from '../src/ui/i18n/locales.ts';

test('exactly three product roles map from every stored role; unknown roles get nothing', () => {
  assert.equal(productRole('citizen'), 'citizen');
  for (const stored of ['admin', 'incident_commander', 'control_room_operator', 'officer']) assert.equal(productRole(stored), 'control_room');
  for (const stored of ['field_crew', 'range_officer']) assert.equal(productRole(stored), 'field');
  assert.equal(productRole('viewer'), null);
  assert.equal(productRole(undefined), null);
});

test('rail order per role is the concept A order, with unique ids and paths that belong to the role', () => {
  assert.deepEqual(NAV.control_room.map(i => i.id), ['queue', 'map', 'fires', 'stations', 'forecast', 'outlook', 'around', 'field', 'notices']);
  assert.deepEqual(NAV.control_room.map(i => i.label), ['Queue', 'Map', 'Fires', 'Stations', 'Forecast', 'Spread outlook', 'Around me', 'Field teams', 'Notices']);
  assert.deepEqual(NAV.field.map(i => i.label), ['Around me', 'Forecast', 'Record', 'Stations', 'More']);
  assert.deepEqual(NAV.citizen.map(i => i.label), ['Home', 'Near me', 'Report', 'Community', 'Account']);
  for (const [role, items] of Object.entries(NAV)) {
    assert.equal(new Set(items.map(i => i.id)).size, items.length);
    assert.equal(new Set(items.map(i => i.path)).size, items.length);
    assert.ok(items.every(i => roleOfPath(i.path) === role), role);
    assert.ok(items.every(i => !('primary' in i)), `${role}: no raised primary action any more`);
  }
});

test('the phone bar is five flat tabs, Record third for the range officer, and four places plus More for the control room', () => {
  assert.equal(phoneTabs('field').tabs.length, 5);
  assert.equal(phoneTabs('field').tabs[2]!.label, 'Record');
  assert.equal(phoneTabs('citizen').tabs.length, 5);
  const ops = phoneTabs('control_room');
  assert.deepEqual(ops.tabs.map(i => i.id), [...PHONE_TABS_CONTROL_ROOM]);
  assert.deepEqual(ops.more.map(i => i.id), ['fires', 'outlook', 'around', 'field', 'notices']);
  assert.deepEqual(phoneTabs('control_room', { plans: true }).more.map(i => i.id).slice(-1), ['plans']);
});

test('Plans joins the control-room rail after Notices only while planning is on', () => {
  assert.equal(navFor('control_room').some(i => i.id === 'plans'), false);
  assert.deepEqual(navFor('control_room', { plans: true }).slice(-2).map(i => i.id), ['notices', 'plans']);
  assert.equal(navFor('field', { plans: true }).length, 5);
  assert.ok(GATED_NAV.control_room.every(i => i.gate));
});

test('home path per role and where each path belongs on the rail', () => {
  const all = { citizen: true, control_room: true, field: true };
  assert.equal(homePath('citizen', all), '/citizen');
  assert.equal(homePath('control_room', all), '/ops/queue');
  assert.equal(homePath('field', all), '/field/tasks');
  assert.equal(homePath(null), '/login');
  assert.equal(homePath('citizen', { ...BUILT, citizen: false }), '/citizen');
  // control room
  assert.equal(activeItem('control_room', '/ops/incidents/12')?.id, 'queue');
  assert.equal(activeItem('control_room', '/ops/fires/4')?.id, 'fires');
  assert.equal(activeItem('control_room', '/ops/satellite')?.id, 'fires');
  assert.equal(activeItem('control_room', '/ops/outlook')?.id, 'outlook');
  assert.equal(activeItem('control_room', '/ops/around')?.id, 'around');
  assert.equal(activeItem('control_room', '/ops/stations/3')?.id, 'stations');
  assert.equal(activeItem('control_room', '/ops/me'), undefined);
  // range officer
  assert.equal(activeItem('field', '/field/tasks/7')?.id, 'tasks');
  assert.equal(activeItem('field', '/field/satellite')?.id, 'tasks');
  assert.equal(activeItem('field', '/field/notices')?.id, 'more');
  assert.equal(activeItem('field', '/field/me')?.id, 'more');
  assert.equal(activeItem('field', '/field/more')?.id, 'more');
  assert.equal(activeItem('field', '/field/stations/2')?.id, 'stations');
  // citizen
  assert.equal(activeItem('citizen', '/citizen')?.id, 'home');
  assert.equal(activeItem('citizen', '/citizen/report')?.id, 'report');
  assert.equal(activeItem('citizen', '/citizen/reports/5')?.id, 'home');
  assert.equal(activeItem('citizen', '/elsewhere'), undefined);
});

test('every navigation label has English text', () => {
  const rail = (resources.en.translation as unknown as { rail: Record<string, string> }).rail;
  for (const item of [...Object.values(NAV).flat(), ...Object.values(GATED_NAV).flat()]) assert.equal(rail[item.labelKey.split('.')[1]!], item.label, item.labelKey);
});

test('every role has one account page, and the old satellite and field fire paths are no rail items', () => {
  assert.equal(profilePath('citizen'), '/citizen/account');
  assert.equal(profilePath('field'), '/field/me');
  assert.equal(profilePath('control_room'), '/ops/me');
  assert.equal(profilePath(null), '/login');
  assert.equal(roleOfPath(profilePath('control_room')), 'control_room');
  assert.ok(!NAV.control_room.some(i => i.path.includes('satellite') || i.path.includes('whatif')));
});
