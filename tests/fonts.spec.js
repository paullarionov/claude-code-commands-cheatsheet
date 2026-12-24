// Fonts are served from this site (no Google Fonts requests), so the trainer's CSP and offline copy keep working.
const { test, expect } = require('@playwright/test');
for (const path of ['/', '/ru/', '/practice/', '/blog/', '/blog/claude-code-permissions-guide.html', '/about.html', '/exams/ccar-f/']) {
  test(`fonts load locally on ${path}`, async ({ page }) => {
    const external = [];
    page.on('request', r => { if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) external.push(r.url()); });
    const fontResp = [];
    page.on('response', r => { if (r.url().includes('/fonts/')) fontResp.push(r.status()); });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const ok = await page.evaluate(() => document.fonts.check('16px Epilogue'));
    expect(external).toEqual([]);
    expect(ok).toBe(true);
    expect(fontResp.length).toBeGreaterThan(0);
    expect(fontResp.every(s => s === 200)).toBe(true);
  });
}
