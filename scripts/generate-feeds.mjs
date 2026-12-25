/**
 * Single source of truth: blog/blog-posts.json.
 * Regenerates blog/feed.xml, sitemap.xml and the static post list in blog/index.html
 * from it so they can't drift. The static list is what crawlers and no-JS readers see;
 * the page's script replaces it with the filterable list.
 *
 *   node scripts/generate-feeds.mjs          write the files
 *   node scripts/generate-feeds.mjs --check  exit 1 if the files are stale
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { LANGS, homePath } from '../i18n/langs.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://claude-guides.com';
const EXAMS = ['ccao-f', 'ccdv-f', 'ccdv-p', 'ccar-f', 'ccar-p'];
// The task statement pages, /exams/<exam>/topics/<id>/, built by scripts/build-exams.mjs for each exam with a topics file.
const topicSets = EXAMS.map((code) => resolve(root, `i18n/${code}-topics.json`)).filter(existsSync)
  .map((file) => JSON.parse(readFileSync(file, 'utf8')));

/** Pages that live outside the blog and aren't listed in blog-posts.json. */
const STATIC_PAGES = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/practice/', priority: '0.9', changefreq: 'weekly' },
  { path: '/blog/', priority: '0.9', changefreq: 'weekly' },
  { path: '/exams/', priority: '0.9', changefreq: 'monthly' },
  ...EXAMS.map((code) => ({ path: `/exams/${code}/`, priority: '0.8', changefreq: 'monthly' })),
  ...topicSets.flatMap((topics) => topics.tasks.map((t) => ({ path: `/exams/${topics.exam}/topics/${t.id.replace('.', '-')}/`, priority: '0.6', changefreq: 'monthly' }))),
  { path: '/team/', priority: '0.7', changefreq: 'monthly' },
  { path: '/changelog/', priority: '0.5', changefreq: 'weekly' },
  { path: '/contributors/', priority: '0.4', changefreq: 'monthly' },
  { path: '/about.html', priority: '0.4', changefreq: 'yearly' },
  { path: '/privacy.html', priority: '0.2', changefreq: 'yearly' },
  { path: '/terms.html', priority: '0.2', changefreq: 'yearly' },
  { path: '/refund.html', priority: '0.3', changefreq: 'yearly' },
  ...LANGS.filter((lang) => lang.code !== 'en').map((lang) => ({ path: homePath(lang), priority: '0.8', changefreq: 'weekly' })),
];

const escape = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** RFC-822 date at midnight UTC, which is the granularity blog-posts.json carries. */
const rfc822 = (isoDate) => new Date(`${isoDate}T00:00:00Z`).toUTCString();

const posts = JSON.parse(readFileSync(resolve(root, 'blog/blog-posts.json'), 'utf8')).posts;
const byDateDesc = [...posts].sort((a, b) => b.date.localeCompare(a.date));
const blogPosts = byDateDesc.filter((p) => p.url.startsWith('/blog/'));
const newest = byDateDesc[0].date;

const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Claude Guides Blog</title>
    <link>${SITE}/blog/</link>
    <atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Practical guides, field reports, and research on Claude Code, AI agents, prompt engineering, and automation.</description>
    <language>en-us</language>
    <lastBuildDate>${rfc822(newest)}</lastBuildDate>
    <image>
      <url>${SITE}/og-image.png</url>
      <title>Claude Guides Blog</title>
      <link>${SITE}/blog/</link>
    </image>
${blogPosts
  .map(
    (p) => `
    <item>
      <title>${escape(p.title)}</title>
      <link>${SITE}${p.url}</link>
      <guid isPermaLink="true">${SITE}${p.url}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
      <category>${escape(p.category)}</category>
      <description>${escape(p.excerpt)}</description>
    </item>`
  )
  .join('\n')}

  </channel>
</rss>
`;

const urlEntry = ({ path, priority, changefreq, lastmod }) => `  <url>
    <loc>${SITE}${path}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${STATIC_PAGES.map((p) => urlEntry({ ...p, lastmod: newest })).join('\n')}
${byDateDesc
  .map((p) =>
    urlEntry({
      path: p.url,
      priority: p.url.startsWith('/blog/') ? '0.8' : '0.9',
      changefreq: 'monthly',
      lastmod: p.date,
    })
  )
  .join('\n')}
</urlset>
`;

// Same markup the page's script renders, so the swap on load is invisible.
const card = (p) => `
      <article class="post-card">
        <a href="${p.url}" class="post-title-link"><h2>${escape(p.title)}</h2></a>
        <p class="excerpt">${escape(p.excerpt)}</p>
        <div class="post-meta">${p.readTime ? `<span>${p.readTime} min read</span>` : ''}<span>${escape(p.category)}</span></div>
        ${p.tags.map((t) => `<span class="tag">${escape(t)}</span>`).join('')}
      </article>`;
const START = '<!-- posts:start (generated by scripts/generate-feeds.mjs) -->';
const END = '<!-- posts:end -->';
const indexHtml = readFileSync(resolve(root, 'blog/index.html'), 'utf8');
const [before, rest] = indexHtml.split(START);
if (rest === undefined || !rest.includes(END)) throw new Error('blog/index.html is missing the posts:start/posts:end markers');
const blogIndex = `${before}${START}${byDateDesc.filter((p) => p.url.startsWith('/blog/')).map(card).join('')}
${END}${rest.slice(rest.indexOf(END) + END.length)}`;

const targets = [
  ['blog/feed.xml', feed],
  ['sitemap.xml', sitemap],
  ['blog/index.html', blogIndex],
];

if (process.argv.includes('--check')) {
  const stale = targets.filter(([file, want]) => readFileSync(resolve(root, file), 'utf8') !== want);
  if (stale.length) {
    console.error(`Stale, run "npm run feeds": ${stale.map(([f]) => f).join(', ')}`);
    process.exit(1);
  }
  console.log('feed.xml, sitemap.xml and the blog index are in sync with blog-posts.json');
} else {
  for (const [file, content] of targets) {
    writeFileSync(resolve(root, file), content);
    console.log(`wrote ${file}`);
  }
}
