import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTheme, resolveTheme, THEME_KEY } from '../src/ui/theme.ts';

test('system follows the device: Night when the device is dark, Day otherwise', () => {
  assert.equal(resolveTheme('system', true), 'night');
  assert.equal(resolveTheme('system', false), 'day');
});

test('Sunlight is never chosen automatically, and a chosen mode wins over the device', () => {
  assert.equal(resolveTheme('sun', true), 'sun');
  assert.equal(resolveTheme('sun', false), 'sun');
  assert.equal(resolveTheme('day', true), 'day');
  assert.equal(resolveTheme('night', false), 'night');
});

test('stored values: the three modes, the two old names, anything else is system', () => {
  assert.equal(THEME_KEY, 'tw_theme');
  for (const mode of ['day', 'night', 'sun'] as const) assert.equal(parseTheme(mode), mode);
  assert.equal(parseTheme('light'), 'day');
  assert.equal(parseTheme('dark'), 'night');
  assert.equal(parseTheme('system'), 'system');
  assert.equal(parseTheme('sunlight'), 'system');
  assert.equal(parseTheme(null), 'system');
});
