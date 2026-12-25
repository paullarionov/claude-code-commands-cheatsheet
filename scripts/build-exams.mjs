#!/usr/bin/env node
// Builds the exam pages, English only: exams/index.html and exams/<code>/index.html from i18n/exams.json, and the
// task statement pages exams/<code>/topics/<id>/index.html from i18n/<code>-topics.json, for every exam that has one.
//
//   node scripts/build-exams.mjs          write the pages
//   node scripts/build-exams.mjs --check  fail if a page is out of date
//
// i18n/exams.json holds the facts, copied from the exam READMEs in the claude-certified-architect repository.
// The header and footer are the ones the legal pages use; the language menu comes from navLang, like build-nav-lang.mjs writes it.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homePath, navLang } from '../i18n/langs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://claude-guides.com';
const data = JSON.parse(readFileSync(join(ROOT, 'i18n/exams.json'), 'utf8'));
const { exams, courses, repo } = data;
// One page per task statement, at /exams/<exam>/topics/<id>/, from i18n/<exam>-topics.json where that file exists.
const topicSets = Object.fromEntries(exams
  .map(e => [e.slug, join(ROOT, `i18n/${e.slug}-topics.json`)])
  .filter(([, file]) => existsSync(file))
  .map(([slug, file]) => [slug, JSON.parse(readFileSync(file, 'utf8'))]));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const examUrl = e => `/exams/${e.slug}/`;
const practiceUrl = e => `/practice/#/${e.slug}`;
// The trainer's 10-minute check: two free questions from every domain, then a plan (practice/index.html, #/<code>/check).
const checkUrl = e => `/practice/#/${e.slug}/check`;
// The Open Graph card of each exam page, rendered by scripts/generate-og-image.mjs.
const ogImage = e => `/img/og/${e.slug}.png`;
// The trainer's paid add-on, as practice/index.html and the home page describe it.
const PREMIUM = { perExam: 100, price: '$29' };
// js/ny-promo.js shows the old and the new price on this element while an offer runs.
const price = () => `<span data-premium-price>${PREMIUM.price}</span>`;
const course = id => `https://academy.claude.com/courses/${id}`;
const total = e => e.domains.reduce((n, d) => n + d.questions, 0);
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

// Domains split into three study weeks in blueprint order, keeping the heaviest week as light as possible.
function weeks(domains) {
  const n = domains.length;
  let best = null;
  for (let a = 1; a < n - 1; a++) for (let b = a + 1; b < n; b++) {
    const parts = [domains.slice(0, a), domains.slice(a, b), domains.slice(b)];
    const sums = parts.map(p => p.reduce((s, d) => s + d.weight, 0));
    const score = Math.max(...sums) * 1000 + (Math.max(...sums) - Math.min(...sums));
    if (!best || score < best.score) best = { score, parts };
  }
  return best.parts;
}

// The prompt behind "Quiz me with Claude". It is filled into claude.ai; nothing is sent until the reader sends it.
function quizPrompt(e) {
  return [
    `I am preparing for the ${e.code} (${e.name}) certification exam. Quiz me one question at a time.`,
    `Cover these exam domains in proportion to their weights:\n${e.domains.map((d, i) => `${i + 1}. ${d.name} (${d.weight}%)`).join('\n')}`,
    'Write scenario-based multiple-choice questions with four options (A to D) and one best answer, like the real exam. Wait for my answer before going on.',
    'After each answer, tell me whether I was right, explain why the correct option is right and why each other option is wrong, and cite the Claude documentation page the question is based on. Then ask the next question.',
  ].join('\n\n');
}
const quizUrl = e => 'https://claude.ai/new?q=' + encodeURIComponent(quizPrompt(e));

function jsonLd(obj) {
  return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')}\n</script>`;
}

function breadcrumbs(items) {
  return jsonLd({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })),
  });
}

const STYLE = `<style>
  :root { --bg: #FAF8F5; --surface: #FFFFFF; --border: #EDE6DC; --text: #1C1917; --text-2: #57534E; --accent: #B4552F; --accent-ink: #FFFFFF; --action: #B4552F; --action-ink: #FFFFFF; --error: #B42318; }
  body.night-theme { --bg: #1A1A1A; --surface: #252525; --border: #3A3A3A; --text: #E5E5E5; --text-2: #B8B8B8; --accent: #E8956D; --accent-ink: #1A1A1A; --action: #B4552F; --action-ink: #FFFFFF; --error: #F97066; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: "Epilogue", -apple-system, system-ui, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); font-size: 17px; line-height: 1.65; -webkit-font-smoothing: antialiased; overflow-wrap: break-word; }
  main { max-width: 760px; margin: 0 auto; padding: 104px 24px 24px; }
  .crumbs { font-size: 15px; color: var(--text-2); margin-bottom: 14px; }
  .crumbs ol { list-style: none; margin: 0; display: flex; flex-wrap: wrap; gap: 4px 8px; }
  .crumbs li + li::before { content: "/"; margin-inline-end: 8px; color: var(--text-2); }
  h1 { font-size: 36px; letter-spacing: -0.8px; line-height: 1.15; margin-bottom: 12px; }
  .lede { font-size: 19px; color: var(--text-2); margin-bottom: 24px; }
  h2 { font-size: 24px; line-height: 1.3; margin: 44px 0 12px; padding-top: 20px; border-top: 1px solid var(--border); }
  h2[id] { scroll-margin-top: 72px; }
  h3 { font-size: 19px; line-height: 1.35; font-weight: 600; margin: 24px 0 6px; }
  p { margin-bottom: 14px; }
  ul, ol { margin: 0 0 14px 22px; }
  li { margin-bottom: 6px; }
  a { color: var(--accent); text-underline-offset: 2px; }
  code { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 15px; }
  .note { color: var(--text-2); font-size: 16px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
  .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 18px; border: 1px solid var(--text-2); border-radius: 8px; color: var(--text); background: var(--surface); font-weight: 600; font-size: 16px; text-decoration: none; }
  .btn:hover { border-color: var(--text); }
  .btn.primary { background: var(--action); border-color: var(--action); color: var(--action-ink); }
  .btn.primary:hover { filter: brightness(1.08); }
  button.btn { font-family: inherit; line-height: inherit; cursor: pointer; }
  .btn:focus-visible, a:focus-visible, summary:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .links { list-style: none; margin: 0 0 14px; display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 16px; }
  .links li { margin: 0; }
  .table-wrap { overflow-x: auto; margin: 0 0 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 16px; background: var(--surface); border: 1px solid var(--border); }
  th, td { text-align: left; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid var(--border); }
  thead th { font-weight: 600; color: var(--text-2); font-size: 15px; }
  tbody th { font-weight: 600; width: 34%; }
  td.num, th.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .domain p { margin-bottom: 6px; }
  .domain .meta { color: var(--text-2); font-size: 16px; }
  .weeks { list-style: none; margin: 0 0 14px; }
  .weeks > li { margin-bottom: 18px; padding-left: 16px; border-left: 3px solid var(--border); }
  .weeks h3 { margin-top: 0; }
  details { margin: 6px 0 14px; }
  summary { cursor: pointer; color: var(--accent); min-height: 44px; display: flex; align-items: center; }
  details pre { white-space: pre-wrap; font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 14px; line-height: 1.55; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 14px; }
  .retake { margin: 0 0 14px; }
  .retake .field { display: grid; grid-template-columns: minmax(0, 1fr) 104px; align-items: center; gap: 6px 16px; padding: 10px 0; border-bottom: 1px solid var(--border); }
  .retake .field:first-child { border-top: 1px solid var(--border); }
  .retake label { font-size: 16px; line-height: 1.4; }
  .retake input { width: 100%; min-height: 44px; padding: 8px 12px; font: inherit; font-variant-numeric: tabular-nums; color: var(--text); background: var(--surface); border: 1px solid var(--text-2); border-radius: 8px; }
  .retake input[aria-invalid="true"] { border-color: var(--error); border-width: 2px; }
  .retake .error { grid-column: 1 / -1; margin: 0; color: var(--error); font-size: 15px; font-weight: 600; }
  .retake .error:empty { display: none; }
  .retake .actions { margin-top: 16px; }
  .retake-result:empty { display: none; }
  .retake-result { margin: 8px 0 14px; padding: 18px 20px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
  .retake-result h3 { margin-top: 0; }
  .retake-result ol { margin-bottom: 18px; }
  .retake-result ol > li { margin-bottom: 12px; }
  .retake-result li p { margin: 2px 0 0; }
  .retake-result .meta { color: var(--text-2); font-size: 16px; }
  .retake-result .schedule { margin: 0 0 10px 22px; }
  .cards { list-style: none; margin: 0 0 14px; display: grid; gap: 14px; }
  .cards li { margin: 0; padding: 18px 20px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
  .cards h2 { margin: 0 0 4px; padding: 0; border: 0; font-size: 21px; }
  .cards h2 a { color: var(--text); text-decoration: none; }
  .cards h2 a:hover { text-decoration: underline; }
  .cards .code { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 15px; font-weight: 500; color: var(--accent); display: block; }
  .cards p { margin: 4px 0 0; }
  .cards .facts { color: var(--text-2); font-size: 16px; }
  @media (max-width: 640px) {
    main { padding-top: 88px; padding-inline: 18px; }
    h1 { font-size: 29px; }
    h2 { font-size: 22px; }
    .lede { font-size: 18px; }
    th, td { padding: 8px 9px; }
    tbody th { width: 40%; }
  }
</style>`;

function page({ path, title, description, crumbs, body, head = '', image = '/og-image.png' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="Claude Guides">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}${image}">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
${STYLE}
<link rel="preload" href="/fonts/epilogue-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/fonts.css">
<link rel="stylesheet" href="/css/site.css">
<script src="/js/analytics.js" defer></script>
<script src="/js/ny-promo.js" defer></script>
<script src="/js/subscribe.js" defer></script>
${head}${breadcrumbs(crumbs)}
</head>
<body>
<script>try { if (localStorage.getItem('nightTheme') === 'enabled') document.body.classList.add('night-theme'); } catch (e) {}</script>
<nav class="navbar">
  <div class="nav-container">
    <a href="/" class="logo"><img src="/favicon.svg" alt="Claude Code logo" class="logo-img" width="24" height="24">Claude Guides</a>
    <ul class="nav-menu">
      <li><a href="/practice/">Practice</a></li>
      <li><a href="/exams/" aria-current="page">Exams</a></li>
      <li class="nav-guide"><a href="https://github.com/paullarionov/claude-certified-architect#study-guide" target="_blank" rel="noopener">Guide&nbsp;<span aria-hidden="true">↗</span><span class="vh"> (opens in a new tab)</span></a></li>
      <li><a href="/practice/#premium">Premium</a></li>
      <li><a href="/blog/">Blog</a></li>
    </ul>
    ${navLang({ current: 'en', href: homePath, label: 'Language' })}
  </div>
</nav>
<main>
<nav class="crumbs" aria-label="Breadcrumb"><ol>${crumbs.map(([name, href], i) => (i === crumbs.length - 1
    ? `<li><span aria-current="page">${esc(name)}</span></li>`
    : `<li><a href="${href}">${esc(name)}</a></li>`)).join('')}</ol></nav>
${body.trim()}
<div class="subscribe" data-subscribe="exam"></div>
</main>
<script src="/js/navbar-loader.js" defer></script>
<footer class="site-footer">
  <span><a href="/">Certification</a> <a href="/practice/">Practice tests</a> <a href="/blog/">Blog</a> <a href="https://github.com/paullarionov/claude-certified-architect">GitHub</a></span>
  <span>© 2026 Claude Guides. Independent community project, not affiliated with or endorsed by Anthropic.</span>
  <span><a href="/about.html">About</a> <a href="/privacy.html">Privacy</a> <a href="/terms.html">Terms</a> <a href="/refund.html">Refunds</a></span>
</footer>
</body>
</html>
`;
}

function examPage(e) {
  const h1 = `${e.code}: ${e.name} exam`;
  const other = exams.filter(x => x !== e);
  const prerequisites = e.recommended
    ? esc(e.format.Prerequisites).replace(e.recommended.toUpperCase(), `<a href="/exams/${e.recommended}/">${e.recommended.toUpperCase()}</a>`)
    : esc(e.format.Prerequisites);
  const rows = Object.entries(e.format).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${k === 'Prerequisites' ? prerequisites : esc(v)}</td></tr>`).join('\n');

  // Every course once, in the order the domains first list it, with the domains it serves.
  const byCourse = new Map();
  e.domains.forEach((d, i) => d.courses.forEach(c => byCourse.set(c, [...(byCourse.get(c) || []), i])));
  const courseItems = [...byCourse].map(([id, idx]) => `<li><a href="${course(id)}" rel="noopener">${esc(courses[id])}</a>: domain${idx.length > 1 ? 's' : ''} ${list(idx.map(i => String(i + 1)))}</li>`).join('\n');

  const plan = weeks(e.domains.map((d, i) => ({ ...d, no: i + 1 })));
  const fullFree = total(e) >= e.fullLength;
  const weekItems = plan.map((part, w) => {
    const weight = part.reduce((s, d) => s + d.weight, 0), qs = part.reduce((s, d) => s + d.questions, 0);
    const ids = new Set(part.flatMap(d => d.courses));
    return `<li>
<h3>Week ${w + 1}: domain${part.length > 1 ? 's' : ''} ${list(part.map(d => String(d.no)))} (${weight}% of the exam)</h3>
<p>${part.map(d => `${esc(d.name)} (${d.weight}%)`).join(', ')}.</p>
<p>Read ${part.length > 1 ? "these domains'" : "this domain's"} task statements in the <a href="${esc(e.guide)}" rel="noopener">official exam guide</a> and take the free course${ids.size > 1 ? 's' : ''} for ${part.length > 1 ? 'them' : 'it'} (${[...ids].map(id => `<a href="${course(id)}" rel="noopener">${esc(courses[id])}</a>`).join(', ')}). Then practise only ${part.length > 1 ? 'these domains' : 'this domain'} in the <a href="${practiceUrl(e)}">trainer</a> (${qs} free questions): pick ${part.length > 1 ? 'them' : 'it'} in practice mode and read the explanation of every question you miss.</p>
</li>`;
  }).join('\n');
  const timed = fullFree
    ? `the real exam's pace and length: all ${total(e)} free questions in 120 minutes`
    : `the real exam's pace of ${e.fullLength} questions in 120 minutes; with the ${total(e)} free questions the longest timed run is ${total(e)} questions`;

  const body = `
<h1>${esc(h1)}</h1>
<p class="lede">${esc(e.who)}</p>
<div class="actions">
<a class="btn primary" href="${practiceUrl(e)}">Practise ${e.code} questions</a>
<a class="btn" href="${checkUrl(e)}">10-minute domain check</a>
<a class="btn" href="${esc(quizUrl(e))}" rel="noopener" target="_blank">Quiz me with Claude</a>
</div>
<p class="note">Not sure where to start? The <a href="${checkUrl(e)}">domain check</a> asks two free questions from each of the ${e.domains.length} domains and tells you which ones to study first.</p>
<p class="note">Premium adds ${PREMIUM.perExam} harder ${e.code} questions and full-length mock exams of ${e.fullLength} questions in 120 minutes: ${price()} once for all five exams, with a 10-day money-back guarantee. <a href="${practiceUrl(e)}">Try one Premium question free</a> or <a href="/practice/#premium">see what Premium includes</a>. Preparing a team? See <a href="/team/">team options</a>.</p>
<ul class="links">
<li><a href="${esc(e.guide)}" rel="noopener">Official exam guide (PDF)</a></li>
<li><a href="${esc(e.samples)}" rel="noopener">Official sample questions</a></li>
<li><a href="${repo}/blob/main/exams/${e.slug}/practice.en.md" rel="noopener">The ${total(e)} free questions on GitHub</a></li>
</ul>

<h2>Exam format</h2>
<div class="table-wrap"><table>
<tbody>
${rows}
</tbody>
</table></div>
<p class="note">${esc(e.source)}</p>
${e.changes ? `
<h2>What changed in exam guide 1.2</h2>
<ul>
${e.changes.map(c => `<li>${esc(c).replace(/(--[a-z-]+|REVIEW\.md|CLAUDE\.md)/g, '<code>$1</code>')}</li>`).join('\n')}
</ul>
<p class="note">${esc(e.changesGap)}</p>
` : ''}
<h2>Domains and weights</h2>
<div class="table-wrap"><table>
<thead><tr><th scope="col">#</th><th scope="col">Domain</th><th scope="col" class="num">Weight</th><th scope="col" class="num">Free questions</th></tr></thead>
<tbody>
${e.domains.map((d, i) => `<tr><td>${i + 1}</td><td>${esc(d.name)}</td><td class="num">${d.weight}%</td><td class="num">${d.questions}</td></tr>`).join('\n')}
</tbody>
</table></div>
<p class="note">The ${total(e)} free practice questions follow the blueprint weights, rounded to whole questions. ${esc(data.aboutQuestions)}</p>

<h2>What the exam tests</h2>
${e.domains.map((d, i) => `<div class="domain">
<h3>${i + 1}. ${esc(d.name)}</h3>
<p class="meta">${d.weight}% of the exam, ${d.questions} free practice questions</p>
<p>${esc(d.tests)}</p>
</div>`).join('\n')}

${topicSets[e.slug] ? topicIndex(e) : ''}<h2>Free Claude Academy courses</h2>
<p>Anthropic's free courses on academy.claude.com that match the ${e.code} domains:</p>
<ul>
${courseItems}
</ul>
${e.studyGuide ? `
<h2>Study guide</h2>
<p>${esc(e.studyGuide)} <a href="${repo}/blob/main/guide_en.md" rel="noopener">Read the study guide on GitHub</a>.</p>
` : ''}
<h2>Preparation plan</h2>
<p>A four-week plan built from the domain weights: three weeks of study, with the domains taken in blueprint order and split so that each week covers about a third of the exam, then a week of review. Stretch or shorten it to the time you have; the weights say how much of the exam a domain is worth, not how hard it is for you.</p>
<ol class="weeks">
${weekItems}
<li>
<h3>Week 4: review and a timed exam</h3>
<p>Practise the questions you missed or saved across all domains, then take a timed run in the trainer's exam mode. Exam mode samples questions by domain weight and gives no feedback until you submit. It runs at ${timed}. Go back to the course and the questions of any domain that is still weak, and check the official exam guide again before you book.</p>
</li>
</ol>

<h2 id="retake-plan">Retake plan</h2>
<p>If you did not pass, the official score report shows pass or fail, your scaled score and the percentage of questions you got right in each domain; enter those percentages here to see which domains cost you the most points and where to start.</p>
<form class="retake" id="retake-form" data-exam="${e.slug}" data-code="${e.code}" novalidate hidden>
${e.domains.map((d, i) => `<div class="field">
<label for="retake-${i + 1}">${esc(d.name)} (${d.weight}% of the exam)</label>
<input id="retake-${i + 1}" name="domain-${i + 1}" type="number" inputmode="decimal" min="0" max="100" step="1" data-name="${esc(d.name)}" data-weight="${d.weight}" aria-describedby="retake-${i + 1}-error">
<p class="error" id="retake-${i + 1}-error"></p>
</div>`).join('\n')}
<div class="actions"><button class="btn primary" type="submit">Build my plan</button></div>
</form>
<noscript><p class="note">The plan needs JavaScript. Without it, start with the domain where weight times the percentage you missed is largest.</p></noscript>
<div class="retake-result" id="retake-result" aria-live="polite"></div>

<h2>Quiz me with Claude</h2>
<p><a href="${esc(quizUrl(e))}" rel="noopener" target="_blank">Open claude.ai with a quiz prompt for ${e.code}</a>. Claude asks one scenario-based multiple-choice question at a time across the ${e.domains.length} domains, explains each answer and cites the Claude documentation. The prompt is only filled in; nothing is sent until you send it from your own account. Claude writes these questions on the spot, so check its answers against the documentation it cites.</p>
<details>
<summary>See the prompt</summary>
<pre>${esc(quizPrompt(e))}</pre>
</details>

<h2>Frequently asked questions</h2>
${examFaq(e).map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}

<h2>Other Claude certification exams</h2>
<ul>
${other.map(x => `<li><a href="${examUrl(x)}">${x.code}: ${esc(x.name)}</a></li>`).join('\n')}
</ul>
<p><a href="/exams/">Compare all five exams</a></p>
`;
  const f = e.format;
  return page({
    path: examUrl(e),
    title: `${h1} | Claude Guides`,
    description: `${e.code} (${e.name}): ${f.Items.replace(/ \(.*/, '')} items in 120 minutes, pass at 720, ${f.Fee.replace(' USD', '')}. The ${e.domains.length} domains and their weights, free Claude Academy courses, a study plan and ${total(e)} free practice questions.`,
    crumbs: [['Certification', '/'], ['Exams', '/exams/'], [e.code, examUrl(e)]],
    head: `<script src="/js/retake-plan.js" defer></script>\n${examData(e)}\n`,
    image: ogImage(e),
    body,
  });
}

// The facts people search for, from the exam guide: shown on the page and repeated in its FAQPage data.
function examFaq(e) {
  const f = e.format;
  return [
    [`How much does the ${e.code} exam cost?`, `${f.Fee}. ${f.Delivery}.`],
    [`How long is the ${e.code} exam and how many questions does it have?`, `${f['Time limit']}, ${f.Items} items. ${f['Item format']}.`],
    [`What is the passing score for ${e.code}?`, `${f['Passing score']}.`],
    [`How long is the ${e.code} certification valid?`, `${f.Validity}.`],
    [`Are there prerequisites for ${e.code}?`, f.Prerequisites],
    [`Who is the ${e.code} exam for?`, e.who],
  ];
}

// Course and FAQPage data for an exam page: what the exam is, and the questions its FAQ section answers.
function examData(e) {
  const faq = examFaq(e);
  return [jsonLd({
    '@context': 'https://schema.org', '@type': 'Course',
    name: `${e.code}: ${e.name} exam preparation`,
    description: e.who,
    url: SITE + examUrl(e),
    inLanguage: 'en',
    isAccessibleForFree: true,
    educationalLevel: e.level,
    teaches: e.domains.map(d => d.name),
    provider: { '@type': 'Organization', name: 'Claude Guides', url: `${SITE}/` },
    hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'online', courseWorkload: 'P4W' },
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', category: 'Free', url: SITE + practiceUrl(e) },
  }), jsonLd({
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  })].join('\n');
}

function indexPage() {
  const body = `
<h1>Claude certification exams</h1>
<p class="lede">${esc(data.intro)} Each exam has a page with its format, domain weights, free courses, a preparation plan and free practice questions.</p>
<ul class="cards">
${exams.map(e => `<li>
<h2><a href="${examUrl(e)}"><span class="code">${e.code}</span>${esc(e.name)}</a></h2>
<p>${esc(e.audience)}.</p>
<p class="facts">${e.track}, ${e.level}. ${esc(e.format.Fee.replace(' USD', ''))}, ${esc(e.format.Items.replace(/ \(.*/, ''))} items. <a href="${practiceUrl(e)}">${total(e)} free practice questions</a></p>
</li>`).join('\n')}
</ul>
<p>${esc(data.common)}</p>

<h2>Compare the exams</h2>
<div class="table-wrap"><table>
<thead><tr><th scope="col">Exam</th><th scope="col">Level</th><th scope="col">For whom</th><th scope="col" class="num">Fee</th><th scope="col" class="num">Free questions</th></tr></thead>
<tbody>
${exams.map(e => `<tr><td><a href="${examUrl(e)}">${e.code}</a></td><td>${e.track}, ${e.level}</td><td>${esc(e.audience)}</td><td class="num">${esc(e.format.Fee.replace(' USD', ''))}</td><td class="num"><a href="${practiceUrl(e)}">${total(e)}</a></td></tr>`).join('\n')}
</tbody>
</table></div>

<h2>Which exam to take</h2>
<ul>
${data.which.map(w => `<li>${esc(w)}</li>`).join('\n')}
</ul>
<p>${esc(data.whichNote)}</p>
<p class="note">${esc(data.otherNames)}</p>

<h2>Practise</h2>
<p>The <a href="/practice/">trainer</a> keeps your progress in your browser, brings missed questions back and runs timed exams at the real pace. It is free and needs no sign-up.</p>
`;
  return page({
    path: '/exams/',
    title: 'Claude certification exams: CCAO-F, CCDV-F, CCDV-P, CCAR-F, CCAR-P | Claude Guides',
    description: 'The five Claude certification exams compared: who each is for, fee, format and domains, with free Claude Academy courses and free practice questions for every exam.',
    crumbs: [['Certification', '/'], ['Exams', '/exams/']],
    body,
  });
}

// Task statement pages. The questions are shown with their options; the answer sits in a <details>, so no script is needed.
const examOf = slug => exams.find(e => e.slug === slug);
const topicUrl = (slug, t) => `/exams/${slug}/topics/${t.id.replace('.', '-')}/`;
const taskDomain = (e, t) => e.domains[Number(t.id.split('.')[0]) - 1];
// The banks cite the Markdown copies of the docs; readers get the HTML page, as the trainer links them.
const DOC_HOSTS = ['platform.claude.com', 'docs.claude.com', 'code.claude.com', 'modelcontextprotocol.io'];
const docUrl = url => { const u = new URL(url); if (DOC_HOSTS.includes(u.hostname)) u.pathname = u.pathname.replace(/\.md$/, ''); return u.href; };
const sourceLink = s => `<a href="${esc(docUrl(s.url))}" rel="noopener">${esc(s.section)}</a> (${esc(new URL(s.url).hostname)})`;

const TOPIC_STYLE = `<style>
  .q { margin: 0 0 28px; padding: 18px 20px 6px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; }
  .q h3 { margin-top: 0; }
  .q .qid { color: var(--text-2); font-weight: 400; font-size: 15px; }
  .q .ask { font-weight: 600; }
  .opts { list-style: none; margin: 0 0 8px; }
  .opts li { display: grid; grid-template-columns: 1.6em minmax(0, 1fr); gap: 4px; margin-bottom: 8px; }
  .opts b { font-weight: 600; }
  .q details { border-top: 1px solid var(--border); margin: 12px 0 8px; }
  .q details[open] summary { margin-bottom: 6px; }
  .q details ul { margin-bottom: 10px; }
  .pager { list-style: none; margin: 0 0 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
  .pager li { margin: 0; }
  .pager a { display: block; height: 100%; padding: 14px 16px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); text-decoration: none; }
  .pager a:hover { border-color: var(--text-2); }
  .pager .dir { display: block; color: var(--text-2); font-size: 15px; }
  .pager .next { text-align: right; }
</style>
`;

function topicIndex(e) {
  const topics = topicSets[e.slug];
  return `<h2 id="task-statements">The ${topics.tasks.length} task statements</h2>
<p>The official exam guide lists ${topics.tasks.length} task statements, and the exam items are written against them. Each one has a page here with what it covers, the key points and the free practice questions written for it.</p>
${e.domains.map((d, i) => `<h3>${i + 1}. ${esc(d.name)}</h3>
<ul>
${topics.tasks.filter(t => taskDomain(e, t) === d).map(t => `<li><a href="${topicUrl(e.slug, t)}">${t.id} ${esc(t.title)}</a></li>`).join('\n')}
</ul>`).join('\n')}

`;
}

function questionBlock(topics, id, n) {
  const q = topics.questions[id];
  const others = Object.keys(q.options).filter(k => k !== q.answer);
  return `<section class="q" aria-labelledby="${id}">
<h3 id="${id}">Question ${n} <span class="qid">(${id.slice(-3)})</span></h3>
<p>${esc(q.scenario)}</p>
<p class="ask">${esc(q.question)}</p>
<ol class="opts">
${Object.entries(q.options).map(([k, v]) => `<li><b>${k}.</b><span>${esc(v)}</span></li>`).join('\n')}
</ol>
<details>
<summary>Show answer</summary>
<p><strong>Answer: ${q.answer}.</strong> ${esc(q.explanations[q.answer])}</p>
<p>Why the other options are wrong:</p>
<ul>
${others.map(k => `<li>${k}: ${esc(q.explanations[k])}</li>`).join('\n')}
</ul>
<p>Source: ${q.sources.map(sourceLink).join(', ')}</p>
</details>
</section>`;
}

function topicPage(topics, t, i) {
  const e = examOf(topics.exam), d = taskDomain(e, t), no = e.domains.indexOf(d) + 1;
  const topicUrl_ = x => topicUrl(e.slug, x);
  const prev = topics.tasks[i - 1], next = topics.tasks[i + 1];
  const h1 = `${e.code} task ${t.id}: ${t.title}`;
  // Each documentation page once, with the sections the questions cite.
  const docs = new Map();
  for (const s of t.questions.flatMap(id => topics.questions[id].sources)) {
    const href = docUrl(s.url), sections = docs.get(href) || [];
    if (!sections.includes(s.section)) docs.set(href, [...sections, s.section]);
  }
  const questions = t.questions.length
    ? `<p>${t.questions.length === 1 ? 'The free question' : `The ${t.questions.length} free questions`} written for task ${t.id}. Pick an answer, then open "Show answer" for the explanation of every option.</p>
${t.questions.map((id, k) => questionBlock(topics, id, k + 1)).join('\n')}
<p>The <a href="${practiceUrl(e)}">trainer</a> has all ${total(e)} free ${e.code} questions, with progress saved in your browser and timed exams.</p>`
    : `<p>Practice questions for this task are in the <a href="${practiceUrl(e)}">trainer</a>.</p>`;
  const body = `
<h1>${esc(h1)}</h1>
<p class="lede">Domain ${no} of the ${e.code} exam: ${esc(d.name)} (${d.weight}% of the exam). One of the ${topics.tasks.length} task statements in the <a href="${esc(e.guide)}" rel="noopener">official exam guide</a>${topics.version ? `, version ${esc(topics.version)}` : ''}.</p>
<div class="actions">
<a class="btn primary" href="${practiceUrl(e)}">Practise ${e.code} questions</a>
<a class="btn" href="${checkUrl(e)}">10-minute domain check</a>
<a class="btn" href="${examUrl(e)}">${e.code} exam page</a>
</div>

<h2>What this task covers</h2>
<p>${esc(t.summary)}</p>
${(topics.changed || []).includes(t.id) ? `<p class="note">${esc(topics.changedNote)}</p>\n` : ''}
<h2>Key points</h2>
<ul>
${t.points.map(p => `<li>${esc(p)}</li>`).join('\n')}
</ul>

<h2>Practice questions</h2>
${questions}
${docs.size ? `
<h2>Documentation</h2>
<p>The documentation pages these questions are based on, with the sections they cite:</p>
<ul>
${[...docs].map(([href, sections]) => `<li><a href="${esc(href)}" rel="noopener">${esc(href.replace(/^https:\/\//, ''))}</a>: ${sections.map(esc).join('; ')}</li>`).join('\n')}
</ul>
` : ''}
<h2>More ${e.code} task statements</h2>
<ul class="pager">
${prev ? `<li><a href="${topicUrl_(prev)}" rel="prev"><span class="dir">Previous: task ${prev.id}</span>${esc(prev.title)}</a></li>` : ''}
${next ? `<li><a class="next" href="${topicUrl_(next)}" rel="next"><span class="dir">Next: task ${next.id}</span>${esc(next.title)}</a></li>` : ''}
</ul>
<p><a href="${examUrl(e)}#task-statements">All ${topics.tasks.length} ${e.code} task statements</a> on the <a href="${examUrl(e)}">${e.code} exam page</a>, and <a href="${practiceUrl(e)}">practise ${e.code} in the trainer</a>.</p>
`;
  return page({
    path: topicUrl_(t),
    title: `${h1} | Claude Guides`,
    description: `What ${e.code} task statement ${t.id} covers, from the official exam guide: ${t.title.charAt(0).toLowerCase() + t.title.slice(1)}. Key points and ${t.questions.length ? `${t.questions.length} free practice question${t.questions.length > 1 ? 's' : ''} with answers` : 'a link to the free practice questions'}.`,
    crumbs: [['Certification', '/'], ['Exams', '/exams/'], [e.code, examUrl(e)], [`Task ${t.id}`, topicUrl_(t)]],
    head: TOPIC_STYLE,
    image: ogImage(e),
    body,
  });
}

const targets = [['exams/index.html', indexPage()], ...exams.map(e => [`exams/${e.slug}/index.html`, examPage(e)]),
  ...Object.values(topicSets).flatMap(topics => topics.tasks.map((t, i) => [`${topicUrl(topics.exam, t).slice(1)}index.html`, topicPage(topics, t, i)]))];
for (const [, html] of targets) if (html.includes('·')) throw new Error('A middle dot slipped into the exam pages');

if (process.argv.includes('--check')) {
  const stale = targets.filter(([rel, html]) => !existsSync(join(ROOT, rel)) || readFileSync(join(ROOT, rel), 'utf8') !== html);
  if (stale.length) {
    console.error(`Out of date, run "node scripts/build-exams.mjs": ${stale.map(([rel]) => rel).join(', ')}`);
    process.exit(1);
  }
  console.log(`The ${targets.length} exam and task statement pages are up to date.`);
} else {
  for (const [rel, html] of targets) {
    mkdirSync(dirname(join(ROOT, rel)), { recursive: true });
    writeFileSync(join(ROOT, rel), html);
  }
  console.log(`Wrote ${targets.length} exam and task statement pages.`);
}
