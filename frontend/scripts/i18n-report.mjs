// Lists the text keys used in the screens that have no English text anywhere. A call t('key', 'English') carries its own English text, so a key missing from locales.ts is fine when the call has that second argument; only a key with neither shows the raw key name on screen.
// (Before 2026-12-15 this counted every key absent from locales.ts, about 950 of 1000, although nearly all carry inline English, and it never failed because only non-English languages counted.) Exit code 1 with --strict when any key has no English at all.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../src/', import.meta.url).pathname;
const files = [];
(function walk(dir) { for (const name of readdirSync(dir)) { const p = join(dir, name); statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(name) && files.push(p); } })(root);

const used = new Map();
// A call t('key', 'English'), t('key', CONSTANT) or t('key', { ..., defaultValue: 'English' }) carries its own English text; t('key') and t('key', { count }) do not.
const call = /\btt?\(\s*(['"`])([A-Za-z0-9_.]+)\1(\s*,\s*(\{?))?/g;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(call)) {
    const english = m[3] ? (m[4] ? /defaultValue\s*:/.test(text.slice(m.index, m.index + 400)) : true) : false;
    if (!used.has(m[2]) || english) used.set(m[2], english || used.get(m[2]) || false);
  }
}

const mod = await import(pathToFileURL(join(root, 'ui/i18n/locales.ts')).href);
const flat = (obj, prefix = '') => Object.entries(obj).flatMap(([k, v]) => typeof v === 'object' && v ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]);
const langs = Object.fromEntries(Object.entries(mod.resources ?? mod.default ?? {}).map(([lng, v]) => [lng, new Set([...flat(v.translation ?? v).map(([k]) => k)])]));

let missing = 0;
for (const [lng, keys] of Object.entries(langs)) {
  const lacking = [...used.keys()].filter(k => !keys.has(k) && !keys.has(k + '_one') && !k.includes('${') && !used.get(k));
  const inline = [...used.keys()].filter(k => !keys.has(k) && !keys.has(k + '_one') && used.get(k)).length;
  console.log(`${lng}: ${lacking.length} of ${used.size} used keys have no English text (${inline} more rely on their inline English, which is fine)`);
  missing += lacking.length;
  if (process.argv.includes('--list') && lng === process.argv[process.argv.indexOf('--list') + 1]) for (const k of lacking) console.log(`  ${k} | ${used.get(k)}`);
}
if (process.argv.includes('--strict') && missing) process.exit(1);
