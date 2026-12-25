const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

/** Fragments fetched and injected by JS — not standalone pages. */
const PARTIALS = new Set(['navbar.html']);

/** Retired addresses kept alive as instant redirects (no navbar, noindex). */
const REDIRECTS = {
  'cheatsheet.html': '/blog/35-claude-code-commands-tricks-workflows.html',
  'cheatsheet-landing-page.html': '/blog/35-claude-code-commands-tricks-workflows.html',
  // April 2026 posts merged into stronger ones on 24 December 2026.
  'blog/boris-cherny-15-hidden-features.html': '/blog/hidden-features.html',
  'blog/anthropic-product-suite.html': '/blog/claude-tools-complete-guide.html',
  'blog/advanced-workflows.html': '/blog/claude-code-architectural-patterns.html',
  'blog/prompt-engineering.html': '/blog/prompt-engineering-complete-guide.html',
  'blog/token-usage.html': '/blog/performance-optimization.html',
  // Addresses people type for the plans (25 December 2026).
  'pricing/index.html': '/#premium',
  'premium/index.html': '/practice/#premium',
};

/** Pages that live in a folder of their own at the site root: /<name>/index.html. */
const SECTIONS = ['team', 'contributors', 'changelog'];

/** Every HTML file the site ships, as repo-relative paths. */
function htmlFiles() {
  const root = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html') && !PARTIALS.has(f) && !(f in REDIRECTS));
  const blog = fs.readdirSync(path.join(ROOT, 'blog')).filter((f) => f.endsWith('.html') && !(`blog/${f}` in REDIRECTS));
  // The home page in the other languages of the study guide: <lang>/index.html, built by scripts/build-home.mjs.
  const langs = fs.readdirSync(ROOT).filter((d) => /^[a-z]{2}(-[a-z]{2})?$/.test(d) && fs.existsSync(path.join(ROOT, d, 'index.html')));
  // The exam pages, English only: exams/index.html and exams/<code>/index.html, built by scripts/build-exams.mjs.
  const exams = fs.readdirSync(path.join(ROOT, 'exams'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, 'exams', d.name, 'index.html')))
    .map((d) => `exams/${d.name}/index.html`);
  // Task statement pages: exams/<code>/topics/<id>/index.html, built by the same script.
  const topics = exams.flatMap((page) => {
    const dir = path.join(ROOT, path.dirname(page), 'topics');
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'index.html')))
      .map((d) => `${path.dirname(page)}/topics/${d.name}/index.html`);
  });
  exams.push(...topics);
  const sections = SECTIONS.filter((d) => fs.existsSync(path.join(ROOT, d, 'index.html'))).map((d) => `${d}/index.html`);
  return [...root, ...blog.map((f) => `blog/${f}`), ...langs.map((d) => `${d}/index.html`), 'exams/index.html', ...exams, ...sections];
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const posts = () => JSON.parse(read('blog/blog-posts.json')).posts;

/**
 * Resolve a local href/src the way a static server rooted at the repo would.
 * Returns null for anything that isn't a local file reference.
 */
function resolveRef(fromFile, ref) {
  if (/^(https?:|mailto:|tel:|data:|javascript:|#)/.test(ref)) return null;
  if (ref.includes('${')) return null; // template literal inside inline JS
  const clean = decodeURIComponent(ref.split('#')[0].split('?')[0]);
  if (!clean) return null;

  let target = clean.startsWith('/')
    ? clean.slice(1)
    : path.posix.join(path.posix.dirname(fromFile), clean);

  if (target === '' || target.endsWith('/')) target += 'index.html';
  return target;
}

/** href="..." and src="..." values in a document, deduped. */
function refsIn(html) {
  const out = new Set();
  for (const m of html.matchAll(/(?:href|src)="([^"]*)"/g)) out.add(m[1]);
  return [...out];
}

const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

/** Pages worth loading in a browser: the two entry points plus every blog page. */
function pageUrls() {
  return htmlFiles().map((f) => (f === 'blog/index.html' || f.startsWith('exams/') || SECTIONS.includes(path.dirname(f)) ? `/${f.replace(/index\.html$/, '')}` : `/${f}`));
}

module.exports = { ROOT, PARTIALS, REDIRECTS, htmlFiles, read, posts, resolveRef, refsIn, exists, pageUrls };
