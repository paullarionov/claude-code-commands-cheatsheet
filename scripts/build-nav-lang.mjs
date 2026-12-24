#!/usr/bin/env node
// Writes the header's language menu (navLang in i18n/langs.mjs) into every page with a navbar,
// except the home pages, which scripts/build-home.mjs builds with the menu in place.
//
//   node scripts/build-nav-lang.mjs          write the menus
//   node scripts/build-nav-lang.mjs --check  fail if a page's menu is missing or out of date
//
// The practice trainer switches language in place (?lang=); the other pages exist in English only,
// so their menu leads to the home page in each language.

import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, homePath, navLang } from '../i18n/langs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const HOMES = new Set(LANGS.map(l => (l.code === 'en' ? 'index.html' : `${l.code}/index.html`)).concat('i18n/home/template.html'));
const BLOCK = /\n\s*<!-- nav-lang:[\s\S]*?<!-- \/nav-lang -->/;
const NAV_END = /(<nav class="navbar">[\s\S]*?<\/ul>)(\s*<\/div>\s*<\/nav>)/;

const menu = rel => (rel === 'practice/index.html'
  ? navLang({ current: 'en', href: l => `/practice/?lang=${l.code}`, label: 'Language' })
  : navLang({ current: 'en', href: homePath, label: 'Language' }));

const checking = process.argv.includes('--check');
// Tracked pages and new ones not yet committed (the exam pages from scripts/build-exams.mjs, for one); .gitignore still applies.
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.html'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
let changed = 0;
for (const rel of files) {
  if (HOMES.has(rel)) continue;
  const path = join(ROOT, rel), html = readFileSync(path, 'utf8'), bare = html.replace(BLOCK, '');
  if (!NAV_END.test(bare)) continue;
  const next = bare.replace(NAV_END, (_, start, end) => `${start}\n    ${menu(rel)}${end}`);
  if (next === html) continue;
  changed++;
  if (checking) console.error(`${rel}: header language menu is out of date`);
  else writeFileSync(path, next);
}
if (checking && changed) { console.error('Run: node scripts/build-nav-lang.mjs'); process.exit(1); }
console.log(checking ? 'Header language menus are up to date.' : `Wrote the header language menu into ${changed} page${changed === 1 ? '' : 's'}.`);
