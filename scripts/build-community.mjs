#!/usr/bin/env node
// Builds the community pages, English only: contributors/index.html and changelog/index.html from i18n/community.json.
//
//   node scripts/build-community.mjs --fetch  refresh i18n/community.json from GitHub (gh api) and the local guide repo (git log)
//   node scripts/build-community.mjs          write the pages from the snapshot, no network
//   node scripts/build-community.mjs --check  fail if a page is out of date
//
// --fetch reads the guide repository at ../claude-certified-architect, or at $GUIDE_REPO. It needs a logged-in gh.
// The page shell (head, header, footer, language menu, breadcrumbs) is the one scripts/build-exams.mjs writes.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { homePath, navLang } from '../i18n/langs.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://claude-guides.com';
const REPO = 'paullarionov/claude-certified-architect';
const GH = `https://github.com/${REPO}`;
const SNAPSHOT = join(ROOT, 'i18n/community.json');
const TEMPLATE = `${GH}/issues/new?template=wrong-answer.yml`;
const CONTRIBUTING = `${GH}/blob/main/CONTRIBUTING.md`;

// ---------------------------------------------------------------------------------------------------------------------
// --fetch: GitHub and git into i18n/community.json

// Accounts that commit for a tool, not a person: the Actions committer, and "claude", the account GitHub maps
// Claude Code's "Co-Authored-By: Claude" trailer to.
const NOT_PEOPLE = new Set(['actions-user', 'claude', 'github-actions', 'dependabot']);
const MAINTAINER = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
// The wrong-answer form titles its issues "Wrong answer: "; older reports were titled by hand.
const REPORT_TITLE = /^wrong answer:|wrong answer|incorrect answer|answer to question|answer is wrong|\bquestion\s+\d+|\bQ\d+\b/i;
const REPORT_BODY = /^### Question id\s*$/m;   // the heading GitHub writes for the form's first field

function gh(path) {
  // One compact JSON value per line, across every page.
  const out = execFileSync('gh', ['api', '--paginate', path, '--jq', '.[]'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  return out.split('\n').filter(Boolean).map(line => JSON.parse(line));
}
function ghOne(path) {
  try { return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); }
  catch { return null; }
}
const day = iso => (iso ? iso.slice(0, 10) : null);
const subjectOf = message => message.split('\n')[0].trim();

// One plain sentence: no markdown, no bare links, ending in a full stop.
function sentence(text) {
  let s = text.replace(/```[\s\S]*?```/g, ' ').replace(/^>.*$/gm, ' ').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ').replace(/[*_`#]/g, '').replace(/\s+/g, ' ').trim();
  s = (s.match(/^.*?[.!?](?=\s|$)/) || [s])[0].trim();
  if (s.length > 160) s = s.slice(0, s.lastIndexOf(' ', 157)) + '...';
  if (s && !/[.!?]$/.test(s)) s += '.';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
// Commit subjects in the guide repo run long; keep the first clause.
function shortSubject(subject) {
  let s = subject.split(/;\s/)[0].replace(new RegExp(`https://github\\.com/${REPO}/(?:issues|pull)/(\\d+)`, 'g'), '#$1').trim();
  if (s.length > 140) s = s.slice(0, s.lastIndexOf(' ', 137)) + '...';
  return s;
}

function fetchContributors() {
  return gh(`repos/${REPO}/contributors?per_page=100`)
    .filter(c => c.type === 'User' && !NOT_PEOPLE.has(c.login) && !c.login.endsWith('[bot]'))
    .map(c => ({ login: c.login, avatar_url: c.avatar_url, html_url: c.html_url, contributions: c.contributions }))
    .sort((a, b) => b.contributions - a.contributions || a.login.localeCompare(b.login, 'en'));
}

function fetchReports() {
  const issues = gh(`repos/${REPO}/issues?state=all&per_page=100`)
    .filter(i => !i.pull_request && (REPORT_TITLE.test(i.title) || REPORT_BODY.test(i.body || '')));
  const timelines = new Map(issues.map(i => [i.number, gh(`repos/${REPO}/issues/${i.number}/timeline?per_page=100`)]));
  const commit = sha => {
    const c = ghOne(`repos/${REPO}/commits/${sha}`);
    return c && { sha: c.sha, subject: subjectOf(c.commit.message), url: `${GH}/commit/${c.sha}` };
  };

  const reports = issues.map(i => {
    const events = timelines.get(i.number);
    const notes = events.filter(e => e.event === 'commented' && MAINTAINER.has(e.author_association));
    const last = notes.at(-1)?.body || '';
    let status = i.state === 'open' ? 'open' : i.state_reason === 'not_planned' ? 'not-a-bug' : 'fixed';
    if (status === 'fixed' && /not a bug|is correct|correct as (it )?is|works as intended/i.test(last)) status = 'not-a-bug';
    let resolution = null, resolution_url = null, duplicate_of = null;

    if (i.state_reason === 'duplicate') {
      // GitHub records "marked as duplicate" on the original issue, at the moment the copy was closed.
      const original = [...timelines].find(([n, evs]) => n !== i.number && evs.some(e => e.event === 'marked_as_duplicate'
        && Math.abs(Date.parse(e.created_at) - Date.parse(i.closed_at)) < 5000));
      if (original) duplicate_of = original[0];
      resolution = duplicate_of ? `Closed as a duplicate of #${duplicate_of}.` : 'Closed as a duplicate of an earlier report.';
      if (duplicate_of) resolution_url = `${GH}/issues/${duplicate_of}`;
    } else if (i.state === 'closed') {
      const closing = events.find(e => e.event === 'closed' && e.commit_id);
      const pr = last.match(new RegExp(`github\\.com/${REPO}/pull/(\\d+)`));
      const referenced = events.filter(e => e.event === 'referenced' && e.commit_id);
      const c = closing ? commit(closing.commit_id) : null;
      const p = !c && pr ? ghOne(`repos/${REPO}/pulls/${pr[1]}`) : null;
      const r = !c && !p ? referenced.map(e => commit(e.commit_id)).find(Boolean) : null;
      if (c || r) {
        const { sha, subject, url } = c || r;
        resolution = `Fixed in commit ${sha.slice(0, 7)}: ${sentence(subject)}`;
        resolution_url = url;
      } else if (p) {
        resolution = `Fixed in pull request #${p.number}: ${sentence(p.title)}`;
        resolution_url = p.html_url;
      } else if (/^\W*(thanks?( you)?\W*)?fixed\b/i.test(last.trim())) {
        resolution = 'The maintainer corrected it and closed the report.';
      } else if (last) {
        resolution = sentence(last);
      } else {
        resolution = status === 'not-a-bug' ? 'Closed without a change.' : 'Closed as fixed.';
      }
    } else {
      resolution = 'Under review against the official documentation.';
    }
    return {
      number: i.number, title: i.title.trim(), url: i.html_url, state: i.state, status,
      created: day(i.created_at), closed: day(i.closed_at), labels: i.labels.map(l => l.name).sort(),
      resolution, resolution_url, duplicate_of,
    };
  });
  // A duplicate takes the outcome of the report it duplicates.
  for (const r of reports) if (r.duplicate_of) r.status = reports.find(o => o.number === r.duplicate_of)?.status || r.status;
  return reports.sort((a, b) => b.number - a.number);
}

function fetchChangelog(guide) {
  const SEP = '\x1f';
  const log = execFileSync('git', ['-C', guide, 'log', '--no-merges', `--format=%H${SEP}%as${SEP}%an${SEP}%s`, 'HEAD', '--',
    'exams', 'guide_*.md', 'utils/questions.schema.json'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  return log.split('\n').filter(Boolean).map(line => line.split(SEP))
    .filter(([, , author, subject]) => !subject.includes('[skip ci]') && !/\[bot\]$|^github-actions|^actions-user$/i.test(author))
    .map(([sha, date, , subject]) => ({ date, sha: sha.slice(0, 7), subject: shortSubject(subject), url: `${GH}/commit/${sha}` }))
    .map((e, i) => [e, i]).sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || i - j).map(([e]) => e);
}

function fetchAll() {
  const guide = resolve(process.env.GUIDE_REPO || join(ROOT, '..', 'claude-certified-architect'));
  if (!existsSync(join(guide, '.git'))) throw new Error(`No guide repository at ${guide}; set GUIDE_REPO`);
  const snapshot = {
    repo: REPO,
    fetched: new Date().toISOString().slice(0, 10),
    contributors: fetchContributors(),
    reports: fetchReports(),
    changelog: fetchChangelog(guide),
  };
  writeFileSync(SNAPSHOT, JSON.stringify(snapshot, null, 2) + '\n');
  console.log(`Wrote i18n/community.json: ${snapshot.contributors.length} contributors, ${snapshot.reports.length} reported questions, ${snapshot.changelog.length} changelog entries.`);
}

if (process.argv.includes('--fetch')) { fetchAll(); process.exit(0); }

// ---------------------------------------------------------------------------------------------------------------------
// Pages, from the snapshot only

const data = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
const { contributors, reports, changelog, fetched } = data;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = iso => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const shortDate = iso => { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1].slice(0, 3)}`; };
const avatar = (url, size) => `${url}${url.includes('?') ? '&' : '?'}s=${size}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function jsonLd(obj) {
  return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')}\n</script>`;
}
function breadcrumbs(items) {
  return jsonLd({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + path })),
  });
}

// The base of build-exams.mjs's page style, plus what these two pages add.
const STYLE = `<style>
  :root { --bg: #FAF8F5; --surface: #FFFFFF; --border: #EDE6DC; --text: #1C1917; --text-2: #57534E; --accent: #B4552F; --accent-ink: #FFFFFF; --action: #B4552F; --action-ink: #FFFFFF; --ok: #1F6B3A; --ok-bg: #E6F2EA; --open: #8A4B0F; --open-bg: #FBEEDD; --muted-bg: #F0EDE8; }
  body.night-theme { --bg: #1A1A1A; --surface: #252525; --border: #3A3A3A; --text: #E5E5E5; --text-2: #B8B8B8; --accent: #E8956D; --accent-ink: #1A1A1A; --action: #B4552F; --action-ink: #FFFFFF; --ok: #8FD6A6; --ok-bg: #1F3326; --open: #F2B878; --open-bg: #3A2A18; --muted-bg: #333333; }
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
  .note { color: var(--text-2); font-size: 16px; }
  .actions { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
  .btn { display: inline-flex; align-items: center; min-height: 44px; padding: 10px 18px; border: 1px solid var(--text-2); border-radius: 8px; color: var(--text); background: var(--surface); font-weight: 600; font-size: 16px; text-decoration: none; }
  .btn:hover { border-color: var(--text); }
  .btn.primary { background: var(--action); border-color: var(--action); color: var(--action-ink); }
  .btn.primary:hover { filter: brightness(1.08); }
  .btn:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .links { list-style: none; margin: 0 0 14px; display: flex; flex-wrap: wrap; gap: 6px 20px; font-size: 16px; }
  .links li { margin: 0; }
  .table-wrap { overflow-x: auto; margin: 0 0 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 16px; background: var(--surface); border: 1px solid var(--border); }
  th, td { text-align: left; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid var(--border); }
  thead th { font-weight: 600; color: var(--text-2); font-size: 15px; }
  .people { list-style: none; margin: 0 0 14px; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .people li { margin: 0; }
  .people a { display: flex; align-items: center; gap: 12px; min-height: 72px; padding: 12px 14px; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; color: var(--text); text-decoration: none; }
  .people a:hover { border-color: var(--text-2); }
  .people img { flex: none; border-radius: 50%; background: var(--muted-bg); }
  .people .who { min-width: 0; display: flex; flex-direction: column; line-height: 1.35; }
  .people .login { font-weight: 600; font-size: 16px; overflow-wrap: anywhere; }
  .people .count { color: var(--text-2); font-size: 14px; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .month { list-style: none; margin: 0 0 14px; }
  .month li { display: grid; grid-template-columns: 4.2em minmax(0, 1fr); gap: 12px; margin: 0; padding: 7px 0; border-bottom: 1px solid var(--border); font-size: 16px; }
  .month time { color: var(--text-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .status { display: inline-block; padding: 1px 9px; border-radius: 999px; font-size: 14px; font-weight: 600; white-space: nowrap; }
  .status.fixed { color: var(--ok); background: var(--ok-bg); }
  .status.open { color: var(--open); background: var(--open-bg); }
  .status.not-a-bug { color: var(--text-2); background: var(--muted-bg); }
  .reports td.date { white-space: nowrap; font-variant-numeric: tabular-nums; }
  .reports .num { color: var(--text-2); }
  @media (max-width: 640px) {
    main { padding-top: 88px; padding-inline: 18px; }
    h1 { font-size: 29px; }
    h2 { font-size: 22px; }
    .lede { font-size: 18px; }
    th, td { padding: 8px 9px; }
    .people { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .people a { flex-direction: column; justify-content: center; gap: 8px; height: 100%; padding: 14px 10px; text-align: center; }
    .people .who { align-items: center; }
    .reports thead { display: none; }
    .reports, .reports tbody, .reports tr, .reports td { display: block; width: 100%; }
    .reports tr { padding: 10px 12px; border-bottom: 1px solid var(--border); }
    .reports td { padding: 2px 0; border: 0; }
  }
</style>`;

function page({ path, title, description, crumbs, body }) {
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
<meta property="og:image" content="${SITE}/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:site_name" content="Claude Guides">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}/og-image.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
${STYLE}
<link rel="preload" href="/fonts/epilogue-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/css/fonts.css">
<link rel="stylesheet" href="/css/site.css">
<script src="/js/analytics.js" defer></script>
<script src="/js/ny-promo.js" defer></script>
${breadcrumbs(crumbs)}
</head>
<body>
<script>try { if (localStorage.getItem('nightTheme') === 'enabled') document.body.classList.add('night-theme'); } catch (e) {}</script>
<nav class="navbar">
  <div class="nav-container">
    <a href="/" class="logo"><img src="/favicon.svg" alt="Claude Code logo" class="logo-img" width="24" height="24">Claude Guides</a>
    <ul class="nav-menu">
      <li><a href="/practice/">Practice</a></li>
      <li><a href="/exams/">Exams</a></li>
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

function contributorsPage() {
  const commits = contributors.reduce((n, c) => n + c.contributions, 0);
  const body = `
<h1>Contributors</h1>
<p class="lede">Thank you to the ${contributors.length} people whose ${commits} commits wrote, translated and corrected the free questions and study guide behind this site.</p>
<ul class="people">
${contributors.map(c => `<li><a href="${esc(c.html_url)}" rel="noopener"><img src="${esc(avatar(c.avatar_url, 96))}" alt="${esc(c.login)}" width="48" height="48" loading="lazy" decoding="async"><span class="who"><span class="login">${esc(c.login)}</span><span class="count">${plural(c.contributions, 'commit')}</span></span></a></li>`).join('\n')}
</ul>
<p class="note">Commit counts from GitHub for <a href="${GH}" rel="noopener">${REPO}</a>, as of ${longDate(fetched)}. Automated accounts are left out.</p>

<h2 id="how-to-contribute">How to contribute</h2>
<p>The questions, explanations and study guide live in a public GitHub repository, and every change is checked against the official Claude documentation.</p>
<ul>
<li>Found a wrong answer, a wrong explanation or an outdated source? <a href="${TEMPLATE}" rel="noopener">Report a wrong answer</a> with the question id and a link to the official page that shows it.</li>
<li>Want to fix it yourself, add a translation or write questions? Read <a href="${CONTRIBUTING}" rel="noopener">CONTRIBUTING.md</a> and open a pull request.</li>
</ul>
<div class="actions">
<a class="btn primary" href="${TEMPLATE}" rel="noopener">Report a wrong answer</a>
<a class="btn" href="/changelog/">See the changelog</a>
</div>
<p>Every report and its outcome is listed under <a href="/changelog/#reports">reported questions</a> in the changelog.</p>
`;
  return page({
    path: '/contributors/',
    title: 'Contributors | Claude Guides',
    description: `The ${contributors.length} people who wrote, translated and corrected the free Claude certification practice questions and study guide, and how to contribute or report a wrong answer.`,
    crumbs: [['Certification', '/'], ['Contributors', '/contributors/']],
    body,
  });
}

const STATUS = { open: 'Open', fixed: 'Fixed', 'not-a-bug': 'Not a bug' };

function changelogPage() {
  const months = [];
  for (const e of changelog) {
    const key = e.date.slice(0, 7);
    if (months.at(-1)?.key !== key) months.push({ key, entries: [] });
    months.at(-1).entries.push(e);
  }
  const monthName = key => { const [y, m] = key.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
  const count = s => reports.filter(r => r.status === s).length;
  const tally = Object.keys(STATUS).filter(count).map(s => `${count(s)} ${STATUS[s].toLowerCase()}`).join(', ');

  const body = `
<h1>Changelog</h1>
<p class="lede">Every change to the free question bank and study guide, and every reported wrong answer with how it was resolved.</p>
<ul class="links">
<li><a href="#changes">Question bank and guide changes</a></li>
<li><a href="#reports">Reported questions</a></li>
</ul>

<h2 id="changes">Question bank and guide changes</h2>
<p>${plural(changelog.length, 'commit')} to the questions, their schema and the study guide in <a href="${GH}" rel="noopener">${REPO}</a>, newest first. Each links to its diff on GitHub.</p>
${months.map(m => `<h3 id="m-${m.key}">${monthName(m.key)}</h3>
<ul class="month">
${m.entries.map(e => `<li><time datetime="${e.date}">${shortDate(e.date)}</time><a href="${esc(e.url)}" rel="noopener">${esc(e.subject)}</a></li>`).join('\n')}
</ul>`).join('\n')}

<h2 id="reports">Reported questions</h2>
<p>Anyone can <a href="${TEMPLATE}" rel="noopener">report a wrong answer</a> on GitHub, and each report is checked against the official Claude documentation page it cites before the question, its explanation or its source is changed.</p>
${reports.length ? `<p class="note">${plural(reports.length, 'report')} so far: ${tally}.</p>
<div class="table-wrap">
<table class="reports">
<thead><tr><th scope="col">Report</th><th scope="col">Status</th><th scope="col">Reported</th><th scope="col">Resolution</th></tr></thead>
<tbody>
${reports.map(r => `<tr><td><a href="${esc(r.url)}" rel="noopener">${esc(r.title)}</a> <span class="num">#${r.number}</span></td><td><span class="status ${r.status}">${STATUS[r.status]}</span></td><td class="date"><time datetime="${r.created}">${longDate(r.created)}</time></td><td>${r.resolution_url ? `<a href="${esc(r.resolution_url)}" rel="noopener">${esc(r.resolution)}</a>` : esc(r.resolution)}</td></tr>`).join('\n')}
</tbody>
</table>
</div>` : '<p>No reports yet.</p>'}
<p class="note">From GitHub issues and the git history of the guide repository, as of ${longDate(fetched)}. Thanks to everyone who reported or fixed something: see the <a href="/contributors/">contributors</a>.</p>
`;
  return page({
    path: '/changelog/',
    title: 'Changelog: question bank and reported answers | Claude Guides',
    description: `Every change to the free Claude certification question bank and study guide, and all ${reports.length} reported wrong answers with their status and resolution.`,
    crumbs: [['Certification', '/'], ['Changelog', '/changelog/']],
    body,
  });
}

const targets = [['contributors/index.html', contributorsPage()], ['changelog/index.html', changelogPage()]];
for (const [, html] of targets) if (html.includes('·')) throw new Error('A middle dot slipped into the community pages');

if (process.argv.includes('--check')) {
  const stale = targets.filter(([rel, html]) => !existsSync(join(ROOT, rel)) || readFileSync(join(ROOT, rel), 'utf8') !== html);
  if (stale.length) {
    console.error(`Out of date, run "node scripts/build-community.mjs": ${stale.map(([rel]) => rel).join(', ')}`);
    process.exit(1);
  }
  console.log(`The ${targets.length} community pages are up to date.`);
} else {
  for (const [rel, html] of targets) {
    mkdirSync(dirname(join(ROOT, rel)), { recursive: true });
    writeFileSync(join(ROOT, rel), html);
  }
  console.log(`Wrote ${targets.length} community pages.`);
}
