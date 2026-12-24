const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ROOT, read } = require('./helpers');

// The home page exists in every language of the study guide, built from i18n/home/*.json.
const LANGS = ['en', 'ar', 'de', 'es', 'fr', 'he', 'hi', 'it', 'ja', 'ko', 'pt-br', 'ru', 'tr', 'uk', 'ur', 'vi', 'zh', 'zh-tw'];
const RTL = new Set(['ar', 'he', 'ur']);
const homeOf = code => (code === 'en' ? '/' : `/${code}/`);

test('every language page is built from its dictionary, and every dictionary is complete', () => {
  execFileSync('node', [path.join(ROOT, 'scripts/build-home.mjs'), '--check'], { cwd: ROOT, stdio: 'pipe' });
});

test.describe('home page in every language', () => {
  const english = read('index.html');
  for (const code of LANGS) {
    test(`${code}: language, links and alternates`, async ({ page }) => {
      await page.goto(homeOf(code));
      const html = page.locator('html');
      await expect(html).toHaveAttribute('dir', RTL.has(code) ? 'rtl' : 'ltr');
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://claude-guides.com${homeOf(code)}`);
      await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(LANGS.length + 1);
      await expect(page.locator('#nav-lang-menu a[aria-current]')).toHaveAttribute('href', homeOf(code));

      const practice = code === 'en' ? '/practice/' : `/practice/?lang=${code}`;
      await expect(page.locator('.hero .btn--primary')).toHaveAttribute('href', practice);
      await expect(page.locator(`a[href="${practice}#/ccar-f"]`)).toHaveCount(1);
      await expect(page.locator('.hero .btn--secondary')).toHaveAttribute('href', new RegExp(`/guide_${code}\\.md$`));
      await expect(page.locator('a[href*="ccar-f-practical"], a[href*="/anki"], img[src*="anki"]')).toHaveCount(0);   // both retired

      const faq = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')]
        .map(s => JSON.parse(s.textContent)).find(d => d['@type'] === 'FAQPage'));
      expect(faq.mainEntity).toHaveLength(5);
      expect(await page.content()).not.toContain('{{');
      if (code !== 'en') {
        // Translated: the visible headings differ from the English page.
        expect(english).not.toContain(`<h1>${await page.locator('h1').innerHTML()}</h1>`);
        await expect(page.locator('h2#faq-h')).not.toHaveText('Questions before you start');
      }
    });
  }
});

test.describe('language suggestion', () => {
  test.use({ locale: 'ru-RU' });

  test('offers the visitor their language once, and remembers a no', async ({ page }) => {
    await page.goto('/');
    const bar = page.locator('.lang-suggest');
    await expect(bar).toHaveAttribute('lang', 'ru');
    await expect(bar.getByRole('link')).toHaveAttribute('href', '/ru/');
    await bar.getByRole('button').click();
    await expect(bar).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.lang-suggest')).toHaveCount(0);
  });

  test('says nothing on the page in the visitor\'s own language', async ({ page }) => {
    await page.goto('/ru/');
    await expect(page.locator('.lang-suggest')).toHaveCount(0);
  });

  test('a language picked in the header menu wins over the browser language', async ({ page }) => {
    await page.goto('/ru/');
    await page.locator('.nav-lang').click();
    await page.locator('#nav-lang-menu a[data-lang="de"]').click();
    await expect(page).toHaveURL(/\/de\/$/);
    await page.goto('/');
    await expect(page.locator('.lang-suggest a')).toHaveAttribute('href', '/de/');
  });
});
