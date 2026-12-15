import assert from 'node:assert/strict';
import test from 'node:test';
import { fromMe, sceneImage, sortFeed } from '../src/features/ops/eventFeed.ts';

test('newest first, or most severe first with the newer one on a tie', () => {
  const rows = [{ id: 'old', time: '2026-12-01T00:00:00Z', severity: 3 }, { id: 'new', time: '2026-12-10T00:00:00Z', severity: 1 }, { id: 'mid', time: '2026-12-05T00:00:00Z', severity: 3 }, { id: 'undated', severity: 0 }];
  assert.deepEqual(sortFeed(rows, 'recent').map(r => r.id), ['new', 'mid', 'old', 'undated']);
  assert.deepEqual(sortFeed(rows, 'severity').map(r => r.id), ['mid', 'old', 'new', 'undated']);
});

test('the picture asks for latitude before longitude, as the service expects', () => {
  assert.match(sceneImage(17.43, 76.74, '2026-12-11'), /BBOX=17\.3650,76\.6400,17\.4950,76\.8400&.*TIME=2026-12-11$/);
});

test('distance and direction from where the person stands', () => {
  assert.deepEqual(fromMe({ lat: 11, lon: 77 }, { lat: 12, lon: 77 }), { km: 111, dir: 'N' });
  assert.deepEqual(fromMe({ lat: 11, lon: 77 }, { lat: 11, lon: 76.95 }), { km: 5.5, dir: 'W' });
});
