const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ROOT, read, htmlFiles } = require('./helpers');

// The header's language menu (navLang in i18n/langs.mjs): on every page, 18 languages in a popover.

test('every page carries the current header language menu', () => {
  execFileSync('node', [path.join(ROOT, 'scripts/build-nav-lang.mjs'), '--check'], { cwd: ROOT, stdio: 'pipe' });
  for (const rel of htmlFiles()) {
    const html = read(rel);
    if (!html.includes('<nav class="navbar">')) continue;
    expect(html, rel).toContain('popovertarget="nav-lang-menu"');
    expect(html.match(/data-lang="/g) || [], rel).toHaveLength(html.includes('class="lang-switch"') ? 36 : 18);
  }
});

test('on an English-only page the menu leads to the home page in the chosen language, and remembers it', async ({ page }) => {
  await page.goto('/blog/');
  const button = page.locator('.navbar .nav-lang');
  await expect(button).toHaveAccessibleName('Language: English');
  await button.click();
  const menu = page.locator('#nav-lang-menu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('a')).toHaveCount(18);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();

  await button.click();
  await menu.getByRole('link', { name: 'Русский' }).click();
  await expect(page).toHaveURL(/\/ru\/$/);
  await expect(page.locator('.navbar .nav-lang')).toHaveAccessibleName(/Русский$/);
  expect(await page.evaluate(() => localStorage.getItem('claude-guides:lang'))).toBe('ru');
});

test('on a home page the menu marks its language and works right to left', async ({ page }) => {
  await page.goto('/ar/');
  await page.locator('.navbar .nav-lang').click();
  await expect(page.locator('#nav-lang-menu a[aria-current]')).toHaveText('العربية');
  await expect(page.locator('#nav-lang-menu a[data-lang="en"]')).toHaveAttribute('href', '/');
});

test('in the trainer the menu switches language in place', async ({ page }) => {
  await page.goto('/practice/?lang=en');
  const button = page.locator('.navbar .nav-lang');
  await expect(button).toHaveAccessibleName('Language: English');
  await button.click();
  await page.locator('#nav-lang-menu').getByRole('link', { name: 'Deutsch' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page).toHaveURL(/\/practice\/$/);
  await expect(page.locator('#nav-lang-menu')).toBeHidden();
  await expect(button.locator('.nav-lang-name')).toHaveText('Deutsch');
  await expect(page.locator('#nav-lang-menu a[aria-current]')).toHaveText('Deutsch');
  await expect(page.locator('#lang-select')).toHaveValue('de');
});
