const { test, expect } = require('@playwright/test');
const { pageUrls } = require('./helpers');

/** Collects console errors and failed requests while a page loads. */
async function loadClean(page, url) {
  const consoleErrors = [];
  const failed = [];

  page.on('console', (msg) => msg.type() === 'error' && consoleErrors.push(msg.text()));
  page.on('response', (res) => res.status() >= 400 && failed.push(`${res.status()} ${res.url()}`));

  await page.goto(url, { waitUntil: 'networkidle' });
  return { consoleErrors, failed };
}

test.describe('every page', () => {
  for (const url of pageUrls()) {
    test(`${url} loads without console or network errors`, async ({ page }) => {
      const { consoleErrors, failed } = await loadClean(page, url);

      // 11 blog pages loaded js/navbar-loader.js relative to blog/, which 404'd.
      expect(failed, `failed requests on ${url}`).toEqual([]);
      expect(consoleErrors, `console errors on ${url}`).toEqual([]);
    });

    test(`${url} renders exactly one navbar`, async ({ page }) => {
      await page.goto(url, { waitUntil: 'networkidle' });

      // navbar-loader used to inject navbar.html's first *element* — a <link> tag —
      // instead of the <nav>, and would duplicate the header once that was fixed.
      // The home pages carry the site's header (header.nav), every other page the navbar.
      const header = page.locator('nav.navbar, header.nav');
      await expect(header).toHaveCount(1);
      await expect(page.locator('body > link')).toHaveCount(0);
      await expect(header.locator('a[href="/blog/"], a[href$="/blog/"]')).toHaveCount(1);
      // Home pages in other languages link the trainer in their own language: /practice/?lang=xx.
      const lang = /^\/([a-z]{2}(?:-[a-z]{2})?)\/index\.html$/.exec(url);
      // The trainer link itself; Premium points into the trainer too (/practice/#premium).
      const practice = header.locator('a[href^="/practice/"]:not([href*="#"])');
      await expect(practice).toHaveCount(1);
      if (lang) await expect(practice).toHaveAttribute('href', `/practice/?lang=${lang[1]}`);
      else await expect(practice).toHaveText(url === '/index.html' ? 'Start practicing' : 'Practice');
    });
  }
});

test.describe('page metadata', () => {
  for (const url of pageUrls()) {
    test(`${url} has a title, description and canonical`, async ({ page }) => {
      await page.goto(url);

      await expect(page).toHaveTitle(/\S/);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https:\/\/claude-guides\.com\//);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\S/);
      await expect(page.locator('h1')).toHaveCount(1);
    });
  }
});
