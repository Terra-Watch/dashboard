import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// The stylesheets are inlined into src/app.css, which does not rebase relative URLs: a relative font path ships broken and the site falls back to another font.
test('the interface font is named from the project root and the file is there', () => {
  const url = /url\('([^']+\.woff2)'\)/.exec(readFileSync('src/styles/tokens.css', 'utf8'))![1];
  assert.ok(url.startsWith('/src/') && existsSync(`.${url}`), url);
});
