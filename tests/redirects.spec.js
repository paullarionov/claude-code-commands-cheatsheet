const { test, expect } = require('@playwright/test');
const { REDIRECTS, read } = require('./helpers');

// Retired pages keep their addresses: links from other sites land on the page that replaced them.
for (const [file, target] of Object.entries(REDIRECTS)) {
  test(`/${file} leads to ${target}`, async ({ page }) => {
    const html = read(file);
    expect(html).toContain('<meta name="robots" content="noindex, follow">');
    expect(html).toContain(`<link rel="canonical" href="https://claude-guides.com${target}">`);
    await page.goto(`/${file}`);
    await expect(page).toHaveURL(new RegExp(`${target.replace(/[.]/g, '\\.')}$`));
  });
}
