#!/usr/bin/env node
// Builds the certification home page in every language of the study guide:
// index.html (English) and <lang>/index.html, from i18n/home/template.html and i18n/home/<lang>.json.
//
//   node scripts/build-home.mjs          write the pages
//   node scripts/build-home.mjs --check  fail if a page is out of date or a dictionary is broken
//
// Template markers: {{key}} is a dictionary entry (trusted HTML written for this site), {{@name}} a value
// computed here for the language. Dictionary entries may use {{@name}} values too, for example in links.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, homePath as home, navLang } from '../i18n/langs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://claude-guides.com';
const REPO = 'https://github.com/paullarionov/claude-certified-architect';


const file = lang => (lang.code === 'en' ? 'index.html' : `${lang.code}/index.html`);
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const escapeAttr = text => text.replace(/&(?!amp;|lt;|gt;|quot;|#\d+;)/g, '&amp;').replace(/"/g, '&quot;');
const plain = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// What a translation must keep from the English entry: every link target and the tags around the text.
const skeleton = html => ({
  hrefs: [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1]).sort(),
  tags: [...html.matchAll(/<\/?([a-z0-9]+)/gi)].map(m => m[1].toLowerCase()).sort(),
});

function check(en, dict, code) {
  const problems = [];
  for (const key of Object.keys(en)) {
    if (!(key in dict)) { problems.push(`${code}: missing ${key}`); continue; }
    const a = skeleton(en[key]), b = skeleton(dict[key]);
    if (JSON.stringify(a.hrefs) !== JSON.stringify(b.hrefs)) problems.push(`${code}: ${key} links differ from English`);
    if (JSON.stringify(a.tags) !== JSON.stringify(b.tags)) problems.push(`${code}: ${key} tags differ from English`);
    if (key.startsWith('meta-') && /["<>]/.test(dict[key])) problems.push(`${code}: ${key} must be plain text without quotes`);
  }
  for (const key of Object.keys(dict)) if (!(key in en)) problems.push(`${code}: unknown key ${key}`);
  return problems;
}

function faqJsonLd(dict) {
  const entities = [];
  for (let i = 1; dict[`faq-${i}-q`]; i++) {
    entities.push({ '@type': 'Question', name: plain(dict[`faq-${i}-q`]), acceptedAnswer: { '@type': 'Answer', text: plain(dict[`faq-${i}-a`]) } });
  }
  const json = JSON.stringify({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: entities }, null, 2);
  return `<script type="application/ld+json">\n${json.replace(/</g, '\\u003c')}\n</script>`;
}

function hreflang() {
  return LANGS.map(l => `<link rel="alternate" hreflang="${l.hreflang}" href="${SITE}${home(l)}">`)
    .concat(`<link rel="alternate" hreflang="x-default" href="${SITE}/">`).join('\n');
}

function langSwitch(lang, dict) {
  const links = LANGS.map(l => `<a href="${home(l)}" lang="${l.hreflang}"${l.dir ? ' dir="rtl"' : ''}${l === lang ? ' aria-current="page"' : ''} data-lang="${l.code}">${l.name}</a>`);
  return `  <nav class="lang-switch" aria-label="${escapeAttr(plain(dict['lang-switch-label']))}">${links.join(' ')}</nav>`;
}

// A one-line offer to switch, in the visitor's language, when their browser or an earlier choice prefers
// another language than this page. Nothing changes until they click; closing it remembers this page's language.
function langSuggest(lang, dicts) {
  const offers = Object.fromEntries(LANGS.map(l => [l.code, {
    url: home(l), name: l.name, dir: l.dir || 'ltr', lang: l.hreflang,
    text: plain(dicts[l.code]['lang-suggest']), go: plain(dicts[l.code]['lang-suggest-go']), close: plain(dicts[l.code]['lang-suggest-close']),
  }]));
  return `<script>
(function () {
  var page = ${JSON.stringify(lang.code)}, offers = ${JSON.stringify(offers)}, KEY = 'claude-guides:lang';
  function pick(tag) {
    tag = String(tag || '').toLowerCase();
    if (/^zh-(tw|hk|mo)|^zh-hant/.test(tag)) return 'zh-tw';
    if (/^zh/.test(tag)) return 'zh';
    if (/^pt/.test(tag)) return 'pt-br';
    var base = tag.split('-')[0];
    return offers[base] ? base : null;
  }
  document.querySelectorAll('.lang-switch a[data-lang]').forEach(function (a) {
    a.addEventListener('click', function () { try { localStorage.setItem(KEY, a.dataset.lang); } catch (e) {} });
  });
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  var want = offers[saved] ? saved : null;
  if (!want) for (var i = 0; i < (navigator.languages || []).length && !want; i++) want = pick(navigator.languages[i]);
  if (!want || want === page) return;
  var o = offers[want], bar = document.createElement('div');
  bar.className = 'lang-suggest'; bar.lang = o.lang; bar.dir = o.dir; bar.setAttribute('role', 'region'); bar.setAttribute('aria-label', o.name);
  var text = document.createElement('span'); text.textContent = o.text.replace('{language}', o.name);
  var go = document.createElement('a'); go.href = o.url; go.textContent = o.go;
  go.addEventListener('click', function () { try { localStorage.setItem(KEY, want); } catch (e) {} });
  var close = document.createElement('button'); close.type = 'button'; close.textContent = o.close;
  close.addEventListener('click', function () { try { localStorage.setItem(KEY, page); } catch (e) {} bar.remove(); });
  bar.append(text, ' ', go, ' ', close);
  (document.querySelector('main') || document.body).prepend(bar);
})();
</script>`;
}

function build(lang, template, dict, dicts) {
  // Counts in the reader's number format ("1,300" reads as 1.3 in German), always in Latin digits.
  const number = n => new Intl.NumberFormat(lang.hreflang, { numberingSystem: 'latn' }).format(n);
  const values = {
    stars: number(5600), forks: number(1300), visitors: number(6990),
    lang: lang.hreflang, dir: lang.dir || 'ltr', locale: lang.locale, url: SITE + home(lang), home: home(lang),
    practice: lang.code === 'en' ? '/practice/' : `/practice/?lang=${lang.code}`,
    guide: `${REPO}/blob/main/guide_${lang.code}.md`,
    // The practical test runs in the trainer, in this language where a translation exists, else in English.
    practical: `${lang.code === 'en' ? '/practice/' : `/practice/?lang=${lang.code}`}#/ccar-f-practical`,
    hreflang: hreflang(), 'faq-jsonld': faqJsonLd(dict), 'lang-switch': langSwitch(lang, dict), 'nav-lang': navLang({ current: lang.code, href: home, label: plain(dict['lang-switch-label']) }), 'lang-suggest': langSuggest(lang, dicts),
  };
  // Meta tags and JSON-LD descriptions are attribute or JSON text: the dictionary keeps them plain.
  let html = template.replace(/\{\{([a-z0-9-]+)\}\}/g, (_, key) => {
    if (!(key in dict)) throw new Error(`${lang.code}: no entry for ${key}`);
    return dict[key];
  });
  html = html.replace(/\{\{@([a-z-]+)\}\}/g, (_, name) => {
    if (!(name in values)) throw new Error(`unknown value @${name}`);
    return values[name];
  });
  // "Go on" arrows point the way the text reads.
  return lang.dir === 'rtl' ? html.replace(/→/g, '←') : html;
}

const template = read('i18n/home/template.html');
const en = JSON.parse(read('i18n/home/en.json'));
const dicts = {}, problems = [];
for (const lang of LANGS) {
  const rel = `i18n/home/${lang.code}.json`;
  if (!existsSync(join(ROOT, rel))) { problems.push(`${lang.code}: ${rel} is missing`); dicts[lang.code] = en; continue; }
  const dict = JSON.parse(read(rel));
  if (lang.code !== 'en') problems.push(...check(en, dict, lang.code));
  dicts[lang.code] = { ...en, ...dict };   // a missing entry shows in English rather than breaking the page
}

const checking = process.argv.includes('--check');
let stale = 0;
for (const lang of LANGS) {
  const html = build(lang, template, dicts[lang.code], dicts);
  const path = join(ROOT, file(lang));
  if (checking) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== html) { problems.push(`${file(lang)} is out of date: run npm run build:home`); stale++; }
  } else {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, html);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  if (checking) process.exit(1);
}
if (!checking) console.log(`Wrote ${LANGS.length} pages${problems.length ? `, ${problems.length} problems above` : ''}.`);
