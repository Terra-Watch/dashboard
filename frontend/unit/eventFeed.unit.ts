import assert from 'node:assert/strict';
import test from 'node:test';
import { chipBudget, placeChips, sceneImage, sortFeed } from '../src/features/ops/eventFeed.ts';

test('a chip that would cover a higher-priority one is left out; chips far enough apart both show', () => {
  const chip = (id: string, x: number, y: number, priority: number) => ({ id, x, y, width: 200, priority });
  assert.deepEqual([...placeChips([chip('low', 100, 100, 1), chip('high', 150, 110, 2), chip('beside', 351, 110, 1), chip('below', 150, 143, 1)])].sort(), ['below', 'beside', 'high']);
});

test('a country view holds few chips, a close view many', () => {
  const chips = [1, 2, 3, 4, 5].map(n => ({ id: String(n), x: n * 300, y: 0, width: 200, priority: n }));
  assert.deepEqual([...placeChips(chips, chipBudget(4))], ['5', '4', '3']);
  assert.equal(placeChips(chips, chipBudget(9)).size, 5);
});

test('newest first, or most severe first with the newer one on a tie', () => {
  const rows = [{ id: 'old', time: '2026-12-01T00:00:00Z', severity: 3 }, { id: 'new', time: '2026-12-10T00:00:00Z', severity: 1 }, { id: 'mid', time: '2026-12-05T00:00:00Z', severity: 3 }, { id: 'undated', severity: 0 }];
  assert.deepEqual(sortFeed(rows, 'recent').map(r => r.id), ['new', 'mid', 'old', 'undated']);
  assert.deepEqual(sortFeed(rows, 'severity').map(r => r.id), ['mid', 'old', 'new', 'undated']);
});

test('the picture asks for latitude before longitude, as the service expects', () => {
  assert.match(sceneImage(17.43, 76.74, '2026-12-11'), /BBOX=17\.3650,76\.6400,17\.4950,76\.8400&.*TIME=2026-12-11$/);
});
