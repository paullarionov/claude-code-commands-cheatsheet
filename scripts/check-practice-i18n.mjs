#!/usr/bin/env node
// Checks the practice page translations against English: every practice/i18n/<lang>.json must have the same keys,
// the same {placeholders} in each string, and an "other" form in each plural. Also checks that the English
// dictionary inlined in practice/index.html is the same as practice/i18n/en.json.
// Usage: node scripts/check-practice-i18n.mjs   (exits 1 and lists the problems if there are any)

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'practice', 'i18n');
const CATEGORIES = ['zero', 'one', 'two', 'few', 'many', 'other'];   // what Intl.PluralRules can return

const problems = [];
const isPlural = value => !!value && typeof value === 'object' && !Array.isArray(value);
const placeholders = text => [...new Set(Array.from(text.matchAll(/\{([A-Za-z0-9_]+)\}/g), m => m[1]))].sort();
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const show = list => (list.length ? list.map(name => `{${name}}`).join(' ') : 'none');

function load(file) {
  try {
    const data = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
    if (!isPlural(data)) throw new Error('not a JSON object');
    return data;
  } catch (err) {
    problems.push(`${file}: cannot be read (${err.message})`);
    return null;
  }
}

const en = load('en.json');
if (!en) report();

// English plurals and strings must themselves be well formed, since every language falls back to them.
for (const [key, value] of Object.entries(en)) {
  if (isPlural(value) && typeof value.other !== 'string') problems.push(`en.json: ${key}: plural without an "other" form`);
  else if (!isPlural(value) && typeof value !== 'string') problems.push(`en.json: ${key}: neither a string nor a plural object`);
}

// The inline copy is what English readers actually see.
const page = readFileSync(join(ROOT, 'practice', 'index.html'), 'utf8');
const inline = /<script type="application\/json" id="i18n-en">([\s\S]*?)<\/script>/.exec(page);
if (!inline) problems.push('practice/index.html: no inline English dictionary (script#i18n-en)');
else if (JSON.stringify(JSON.parse(inline[1])) !== JSON.stringify(en)) {
  problems.push('practice/index.html: the inline English dictionary differs from practice/i18n/en.json');
}

const englishPlaceholders = value => placeholders(isPlural(value) ? value.other : value);

function checkLanguage(file, dict) {
  const where = key => `${file}: ${key}`;
  for (const key of Object.keys(en)) if (!(key in dict)) problems.push(`${where(key)}: missing`);
  for (const key of Object.keys(dict)) if (!(key in en)) problems.push(`${where(key)}: not in en.json`);
  for (const [key, value] of Object.entries(dict)) {
    if (!(key in en)) continue;
    const want = englishPlaceholders(en[key]);
    if (isPlural(en[key])) {
      if (!isPlural(value)) { problems.push(`${where(key)}: must be a plural object like en.json`); continue; }
      if (typeof value.other !== 'string') problems.push(`${where(key)}: plural without an "other" form`);
      for (const [form, text] of Object.entries(value)) {
        if (!CATEGORIES.includes(form)) { problems.push(`${where(key)}: "${form}" is not a plural category (${CATEGORIES.join(', ')})`); continue; }
        if (typeof text !== 'string') { problems.push(`${where(key)}.${form}: not a string`); continue; }
        // A form for a single count ("one", "two", "zero") may spell the number out instead of using {n}.
        const got = placeholders(text), need = form === 'other' ? want : want.filter(name => name !== 'n');
        const optional = form === 'other' ? [] : ['n'];
        if (!same(got.filter(name => !optional.includes(name)), need)) {
          problems.push(`${where(key)}.${form}: placeholders ${show(got)}, English has ${show(want)}`);
        }
      }
    } else if (typeof value !== 'string') {
      problems.push(`${where(key)}: must be a string like en.json`);
    } else if (!same(placeholders(value), want)) {
      problems.push(`${where(key)}: placeholders ${show(placeholders(value))}, English has ${show(want)}`);
    }
  }
}

const files = readdirSync(DIR).filter(name => name.endsWith('.json') && name !== 'en.json').sort();
for (const file of files) {
  const dict = load(file);
  if (dict) checkLanguage(file, dict);
}

report();

function report() {
  if (problems.length) {
    console.error(`practice i18n: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n` + problems.map(p => '  ' + p).join('\n'));
    process.exit(1);
  }
  console.log(`practice i18n: en.json has ${Object.keys(en).length} keys; ${files.length} translation${files.length === 1 ? '' : 's'} checked${files.length ? ` (${files.map(f => f.replace(/\.json$/, '')).join(', ')})` : ''}, no problems.`);
  process.exit(0);
}
