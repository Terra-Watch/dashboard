// Guard for the concept A redesign: the old look and its tokens must not come back (docs/redesign/v2/BUILD_SPEC.md section 5, phase 14).
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const src = new URL('../src/', import.meta.url).pathname;
const files: string[] = [];
(function walk(dir: string) { for (const name of readdirSync(dir)) { const p = join(dir, name); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(src);
const text = new Map(files.map(f => [f, readFileSync(f, 'utf8')]));

const FORBIDDEN = ['rounded-full', 'rounded-xl', 'rounded-2xl', 'bg-action', 'text-ink-muted', '--tw-wi-', '--tw-outlook-', '--tw-prob-', 'lucide-react', 'console.log('];
for (const word of FORBIDDEN) {
  test(`no file in src/ contains ${word}`, () => {
    const hits = [...text].filter(([, body]) => body.includes(word)).map(([f]) => f.replace(src, 'src/'));
    assert.deepEqual(hits, []);
  });
}

test('the old alias layer (--tw-*) is gone from the styles and the screens', () => {
  const hits = [...text].filter(([, body]) => /--tw-[a-z]/.test(body)).map(([f]) => f.replace(src, 'src/'));
  assert.deepEqual(hits, []);
});

// Map style files make no request of their own. Documented allowances, both text and not a request:
//  - style.ts ATTRIBUTION: the credit line links to openstreetmap.org and the data licence pages (shown as a link in the map corner, never fetched).
const MAP_STYLE_FILES = ['features/map/style.ts', 'features/map/mapTokens.ts', 'features/map/contours.ts', 'features/map/elevation.ts', 'features/map/patterns.ts'];
test('map style files contain no http:// or https:// address except the attribution credit line', () => {
  for (const file of MAP_STYLE_FILES) {
    const body = text.get(join(src, file));
    assert.ok(body !== undefined, `${file} exists`);
    const lines = body.split('\n').filter(line => !/^const ATTRIBUTION =/.test(line));
    assert.deepEqual(lines.filter(line => /https?:\/\//.test(line)), [], file);
  }
});
