import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';

// The elevation archives are built by scripts/make_dem.py; the manifest next to them records what was built (docs/DEM.md).
const DIR = new URL('../public/tiles/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('dem.manifest.json', DIR), 'utf8')) as { source: string; archives: Array<{ file: string; bytes: number; sha256: string; tiles: number; zooms: number[] }> };

test('the manifest names both archives and where the data came from', () => {
  assert.deepEqual(manifest.archives.map(a => a.file).sort(), ['dem-fires.pmtiles', 'dem.pmtiles']);
  assert.match(manifest.source, /^https:\/\//);
});

for (const a of manifest.archives) {
  test(`${a.file}: sha256 field is present and the file size matches the manifest`, () => {
    assert.match(a.sha256, /^[0-9a-f]{64}$/);
    assert.ok(a.tiles > 0 && a.zooms.length === 2 && a.zooms[0] <= a.zooms[1]);
    assert.ok(existsSync(new URL(a.file, DIR)), `${a.file} is missing from public/tiles`);
    assert.equal(statSync(new URL(a.file, DIR)).size, a.bytes);
  });
}
