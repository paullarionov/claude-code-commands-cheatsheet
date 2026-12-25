const { test, expect } = require('@playwright/test');
const { CHECKOUT, mockNetwork, withPremium, storeLicense } = require('./helpers/practice-mocks');

// js/ny-promo.js: 10% off Premium with NEWYEAR10 from 25 Dec 2026 to 10 Jan 2027, one deadline for everyone.
test.use({ storageState: { cookies: [], origins: [] } });   // the config switches the offer off for every other test

const IN_WINDOW = new Date('2026-12-28T10:00:00Z');
const TO_DEADLINE = Date.parse('2027-01-10T23:00:00Z') - IN_WINDOW.getTime();   // 13 days 13 hours
const banner = page => page.locator('aside.nyp');
const promoCode = page => page.evaluate(() => window.claudeGuidesPromo.code());

test.describe('New Year offer', () => {
  for (const time of ['2026-12-24T22:00:00Z', '2027-01-11T00:00:00Z']) {
    test(`outside the campaign (${time}): no banner, no code`, async ({ page }) => {
      await page.clock.install({ time: new Date(time) });
      await page.goto('/');
      await expect(page.locator('h1').first()).toBeVisible();
      await expect(banner(page)).toHaveCount(0);
      expect(await promoCode(page)).toBe('');
    });
  }

  test('one deadline for everyone: days and hours to 10 January, the same on every page, then the strip goes', async ({ page }) => {
    const errors = [];
    page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));
    await page.clock.install({ time: IN_WINDOW });
    await page.goto('/');
    await expect(banner(page)).toBeVisible();
    await expect(banner(page)).toContainText('−10% Premium New Year offer, applied at checkout. Ends in');
    await expect(banner(page).getByRole('timer')).toHaveText('13d 13:00');
    await expect(banner(page).getByRole('link', { name: 'Get Premium' })).toHaveAttribute('href', '/practice/');
    expect(await promoCode(page)).toBe('NEWYEAR10');

    // The price on the Premium card: the old one struck through, the new one next to it, read as one phrase.
    const price = page.locator('[data-premium-price]').first();
    await expect(price.locator('s.nyp-was')).toHaveText('$29');
    await expect(price.locator('.nyp-now')).toHaveText('$26.10');
    await expect(price).toHaveAttribute('aria-label', '$26.10, was $29');

    await page.clock.fastForward('05:00');
    await expect(banner(page).getByRole('timer')).toHaveText('13d 12:55');

    // A new visitor, or another page, counts down to the same moment instead of starting over.
    await page.goto('/ru/');
    await expect(banner(page)).toContainText('Новогоднее предложение, применится при оплате');
    await expect(banner(page).getByRole('timer')).toHaveText(/^13\D+12:5\d$/);

    await page.clock.fastForward(TO_DEADLINE - 5 * 60000 + 1000);
    await expect(banner(page)).toContainText('Новогоднее предложение закончилось');
    expect(await promoCode(page)).toBe('');
    await page.clock.fastForward('00:05');
    await page.clock.fastForward('00:01');
    await expect(banner(page)).toHaveCount(0);

    await page.reload();
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect(await promoCode(page)).toBe('');
    await expect(page.locator('[data-premium-price]').first()).toHaveText('$29');
    expect(errors).toEqual([]);
  });

  test('closing the banner hides it on every page, the code still applies until the deadline', async ({ page }) => {
    await page.clock.install({ time: IN_WINDOW });
    await page.goto('/');
    await banner(page).getByRole('button', { name: 'Close' }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.goto('/blog/');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect(await promoCode(page)).toBe('NEWYEAR10');
  });

  test('checkout on /practice/ carries the code while it lasts, and not after', async ({ page }) => {
    await page.clock.install({ time: IN_WINDOW });
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/');
    await expect(banner(page)).toBeVisible();
    const buy = page.locator('#buy');
    await expect(buy).toBeVisible();
    let url = new URL(await buy.getAttribute('href'));
    expect(url.origin + url.pathname).toBe(CHECKOUT);
    expect(url.searchParams.get('discountCode')).toBe('NEWYEAR10');
    expect(url.searchParams.get('redirect_url')).toMatch(/\/practice\/$/);

    // The banner's button goes straight to the same checkout from this page.
    const cta = banner(page).getByRole('link', { name: 'Get Premium' });
    await page.evaluate(() => document.addEventListener('click', event => event.preventDefault()));   // stay on the page
    await cta.click();
    expect(new URL(await cta.getAttribute('href')).searchParams.get('discountCode')).toBe('NEWYEAR10');

    await page.clock.fastForward(TO_DEADLINE + 1000);
    expect(await promoCode(page)).toBe('');
    url = new URL(await page.evaluate(() => window.claudeGuidesCheckout()));
    expect(url.searchParams.has('discountCode')).toBe(false);
  });

  test('a Premium owner never sees the offer', async ({ page }) => {
    await page.clock.install({ time: IN_WINDOW });
    await storeLicense(page);
    await page.goto('/');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect(await promoCode(page)).toBe('');
  });

  test('back from a paid checkout: no strip, then or later, even before the key activates', async ({ page }) => {
    await page.clock.install({ time: IN_WINDOW });
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/?payment_id=pay_1&status=succeeded&email=a%40b.c');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    await page.goto('/');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect(await promoCode(page)).toBe('');
  });

  test('a key that activates while the strip is up takes it away', async ({ page }) => {
    await page.clock.install({ time: IN_WINDOW });
    await page.goto('/');
    await expect(banner(page)).toBeVisible();
    await page.evaluate(() => localStorage.setItem('claude-cert-practice:license', '{"key":"K","instance":"i","sig":"s"}'));
    await page.clock.fastForward('00:15');   // the strip checks every 15 seconds
    await page.clock.fastForward('00:01');
    await expect(banner(page)).toHaveCount(0);
  });

  test('?promo-demo on localhost runs the offer before the campaign, in its own storage', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-24T12:00:00Z') });
    await page.goto('/?promo-demo');
    await expect(banner(page)).toBeVisible();
    expect(await promoCode(page)).toBe('NEWYEAR10');
    expect(await page.evaluate(() => localStorage.getItem('claude-guides:ny2027'))).toBeNull();
    await page.goto('/');
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });
});
