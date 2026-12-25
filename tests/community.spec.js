const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ROOT, read, refsIn, resolveRef, exists } = require('./helpers');

// /contributors/ and /changelog/, built by scripts/build-community.mjs from the snapshot in i18n/community.json.
const data = JSON.parse(read('i18n/community.json'));
const SITE = 'https://claude-guides.com';
const PAGES = { '/contributors/': 'contributors/index.html', '/changelog/': 'changelog/index.html' };

// Avatars come from GitHub: answer them locally so the tests run offline and count no third-party failures.
async function stubAvatars(page) {
  const png = require('node:fs').readFileSync(path.join(ROOT, 'favicon-96x96.png'));
  await page.route('https://avatars.githubusercontent.com/**', route => route.fulfill({ contentType: 'image/png', body: png }));
}

test('the community pages are up to date with i18n/community.json', () => {
  execFileSync('node', [path.join(ROOT, 'scripts/build-community.mjs'), '--check'], { cwd: ROOT, stdio: 'pipe' });
});

for (const [url, file] of Object.entries(PAGES)) {
  test(`${url} has no broken local href/src`, () => {
    const broken = refsIn(read(file)).map(ref => ({ ref, target: resolveRef(file, ref) }))
      .filter(({ target }) => target && !exists(target)).map(({ ref, target }) => `${ref} -> ${target}`);
    expect(broken).toEqual([]);
  });

  test(`${url} loads cleanly with one h1, one navbar, metadata and breadcrumbs`, async ({ page }) => {
    await stubAvatars(page);
    const consoleErrors = [], failed = [], external = [];
    page.on('console', msg => msg.type() === 'error' && consoleErrors.push(msg.text()));
    page.on('response', res => res.status() >= 400 && failed.push(`${res.status()} ${res.url()}`));
    page.on('request', r => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url()); });

    const response = await page.goto(url, { waitUntil: 'networkidle' });
    expect(response.status()).toBe(200);
    expect(failed).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(external).toEqual([]);
    expect(await page.evaluate(() => document.fonts.check('16px Epilogue'))).toBe(true);

    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('nav.navbar')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}${url}`);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE}${url}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
    const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(ld['@type']).toBe('BreadcrumbList');
    expect(ld.itemListElement.map(item => item.item)).toEqual([`${SITE}/`, `${SITE}${url}`]);
    expect(await page.locator('body').innerText()).not.toContain('·');
  });
}

test('/contributors/: a grid of contributors with lazy, sized avatars and the ways to contribute', async ({ page }) => {
  await stubAvatars(page);
  await page.goto('/contributors/');
  await expect(page.locator('h1')).toHaveText('Contributors');
  const cards = page.locator('ul.people > li');
  expect(data.contributors.length).toBeGreaterThan(0);
  await expect(cards).toHaveCount(data.contributors.length);

  const first = data.contributors[0];
  await expect(cards.first().locator('a')).toHaveAttribute('href', first.html_url);
  await expect(cards.first()).toContainText(first.login);
  await expect(cards.first()).toContainText(`${first.contributions} commit`);
  for (const img of await page.locator('ul.people img').all()) {
    await expect(img).toHaveAttribute('loading', 'lazy');
    await expect(img).toHaveAttribute('width', '48');
    await expect(img).toHaveAttribute('height', '48');
    await expect(img).toHaveAttribute('alt', /\S/);
  }

  await expect(page.getByRole('heading', { name: 'How to contribute' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'CONTRIBUTING.md' }))
    .toHaveAttribute('href', 'https://github.com/paullarionov/claude-certified-architect/blob/main/CONTRIBUTING.md');
  await expect(page.getByRole('link', { name: 'Report a wrong answer' }).first())
    .toHaveAttribute('href', 'https://github.com/paullarionov/claude-certified-architect/issues/new?template=wrong-answer.yml');
});

test('/changelog/: changes grouped by month, newest first, and the #reports table', async ({ page }) => {
  await page.goto('/changelog/');
  await expect(page.locator('h1')).toHaveText('Changelog');
  await expect(page.locator('ul.month > li')).toHaveCount(data.changelog.length);
  const months = await page.locator('h2#changes ~ h3[id^="m-"]').evaluateAll(hs => hs.map(h => h.id.slice(2)));
  expect(months.length).toBeGreaterThan(0);
  expect(months).toEqual([...months].sort().reverse());
  expect(new Set(months).size).toBe(months.length);

  const reports = page.locator('#reports');
  await expect(reports).toHaveCount(1);
  await expect(reports).toHaveText('Reported questions');
  await expect(page.locator('table.reports tbody tr')).toHaveCount(data.reports.length);
  for (const [i, r] of data.reports.entries()) {
    const row = page.locator('table.reports tbody tr').nth(i);
    await expect(row.locator('a').first()).toHaveAttribute('href', r.url);
    await expect(row.locator('.status')).toHaveText({ open: 'Open', fixed: 'Fixed', 'not-a-bug': 'Not a bug' }[r.status]);
  }

  await page.goto('/changelog/#reports');
  await expect(page.locator('#reports')).toBeInViewport();
});
