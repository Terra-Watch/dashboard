import assert from 'node:assert/strict';
import test from 'node:test';
import { hiddenLabels, type LabelBox } from '../src/features/map/declutter.ts';

// Kind: unit. Label declutter of the Ops Map (MAP_PLAN 5.8): a label may be hidden, a mark never.
const box = (id: string, x: number, y: number, pri: number, keep = false): LabelBox => ({ id, x, y, w: 100, h: 30, pri, keep });

test('the higher priority keeps its label; the one it covers loses only its label', () => {
  assert.deepEqual([...hiddenLabels([box('station', 10, 10, 10), box('incident', 50, 20, 60)])], ['station']);
});
test('labels that do not overlap all stay', () => {
  assert.equal(hiddenLabels([box('a', 0, 0, 1), box('b', 200, 0, 2), box('c', 0, 100, 3)]).size, 0);
});
test('a chosen item always keeps its label, even against a higher priority', () => {
  assert.deepEqual([...hiddenLabels([box('incident', 10, 10, 60), box('chosen', 40, 15, 1, true)])], ['incident']);
});
test('a label that was hidden does not hide others', () => {
  const hidden = hiddenLabels([box('a', 0, 0, 9), box('b', 60, 0, 5), box('c', 120, 0, 1)]);   // b covers a, c covers b only; b is hidden so c stays
  assert.deepEqual([...hidden], ['b']);
});
test('touching edges do not overlap, and every id is either kept or hidden (nothing is removed)', () => {
  const boxes = [box('a', 0, 0, 2), box('b', 100, 0, 1)];
  assert.equal(hiddenLabels(boxes).size, 0);
});
