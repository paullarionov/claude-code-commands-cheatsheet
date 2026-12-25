/**
 * Renders the site's Open Graph card to og-image.png (1200x630), and one card per exam to img/og/<exam>.png
 * (the exam pages and their task statement pages use it), from i18n/exams.json.
 * Run after changing branding or exam facts: npm run og
 */
import { chromium } from 'playwright-core';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const logo = readFileSync(resolve(root, 'favicon.svg'), 'base64');

const html = `<!doctype html>
<meta charset="utf-8">
<style>
  * { margin: 0; box-sizing: border-box; }
  body {
    width: 1200px; height: 630px; display: flex; flex-direction: column;
    justify-content: center; gap: 28px; padding: 88px;
    background: #FAF8F5; color: #1C1917;
    font-family: Inter, -apple-system, system-ui, sans-serif;
    border-bottom: 14px solid #C96442;
  }
  .brand { display: flex; align-items: center; gap: 18px; }
  .brand img { width: 68px; height: 68px; }
  .brand span { font-size: 38px; font-weight: 700; letter-spacing: -0.5px; }
  h1 { font-size: 72px; line-height: 1.08; font-weight: 800; letter-spacing: -2px; max-width: 15ch; }
  h1 em { font-style: normal; color: #C96442; }
  p { font-size: 30px; color: #57534E; max-width: 30ch; line-height: 1.4; }
  .url { margin-top: 8px; font-size: 26px; font-weight: 600; color: #C96442;
         font-family: 'SF Mono', ui-monospace, monospace; }
</style>
<div class="brand"><img src="data:image/svg+xml;base64,${logo}" alt=""><span>Claude Guides</span></div>
<h1>Claude &amp; AI <em>Certification Prep</em></h1>
<p>Free study guide, 260 practice questions and timed exams. Plus hands-on Claude Code guides.</p>
<div class="url">claude-guides.com</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.screenshot({ path: resolve(root, 'og-image.png') });
console.log('wrote og-image.png (1200x630)');

// One card per exam: the code large, the name, and the facts a searcher compares (fee, items, domains).
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const { exams } = JSON.parse(readFileSync(resolve(root, 'i18n/exams.json'), 'utf8'));
mkdirSync(resolve(root, 'img/og'), { recursive: true });
for (const e of exams) {
  const facts = [e.format.Fee.replace(' USD', ''), `${e.format.Items.replace(/ \(.*/, '')} items`, '120 minutes', `${e.domains.length} domains`];
  const card = html
    .replace(/<h1>[\s\S]*?<\/h1>/, `<h1><em>${esc(e.code)}</em> ${esc(e.name.replace(/^Claude Certified /, ''))}</h1>`)
    .replace(/<p>[\s\S]*?<\/p>/, `<p>${facts.map(f => esc(f).replace(/ /g, '&nbsp;')).join(' / ')}<br>Free practice questions and a study plan.</p>`)
    .replace('<div class="url">claude-guides.com</div>', `<div class="url">claude-guides.com/exams/${e.slug}/</div>`);
  await page.setContent(card, { waitUntil: 'load' });
  await page.screenshot({ path: resolve(root, `img/og/${e.slug}.png`) });
  console.log(`wrote img/og/${e.slug}.png`);
}
await browser.close();
