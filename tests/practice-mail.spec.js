// The emails around Premium, as the page sees them: lost key, the updates list, and the links in our emails.
const { test, expect } = require('@playwright/test');
const { GOOD, mockNetwork, withoutPremium, withPremium, storeLicense } = require('./helpers/practice-mocks');

const bodyOf = (seen, path) => JSON.parse(seen.find(s => s.path === path).body);

test.describe('practice page email', () => {
  test('lost key: the form posts the address and says the same thing whether or not it bought', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/');
    await page.getByText('I already have a license key').click();
    await page.getByLabel(/Lost your key\?/).fill(' buyer@example.com ');
    await page.getByRole('button', { name: 'Email my key' }).click();
    await expect(page.locator('#recover-status')).toContainText('If this address bought Premium');
    await expect(page.locator('#recover-status')).toBeFocused();
    expect(bodyOf(seen, '/v1/recover')).toEqual({ email: 'buyer@example.com' });
    await expect(page.locator('#license-details')).toHaveAttribute('open', '');   // still open after the redraw
  });

  test('lost key: too many tries and a bad address get their own message', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page, { mail: { '/v1/recover': 429 } });
    await page.goto('/practice/');
    await page.getByText('I already have a license key').click();
    await page.getByLabel(/Lost your key\?/).fill('buyer@example.com');
    await page.getByRole('button', { name: 'Email my key' }).click();
    await expect(page.locator('#recover-status')).toContainText('wait a few minutes');
    await expect(page.locator('#recover-status')).toHaveClass(/bad/);
  });

  test('updates: subscribe sends the address and the empty honeypot, then asks to confirm', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/');
    const panel = page.locator('.updates');
    await expect(panel.getByRole('heading', { name: 'Get an email when the exams change' })).toBeVisible();
    await panel.getByLabel('Your email').fill('reader@example.com');
    await panel.getByRole('button', { name: 'Subscribe' }).click();
    await expect(page.locator('#updates-status')).toContainText('confirm your address');
    expect(bodyOf(seen, '/v1/subscribe')).toEqual({ email: 'reader@example.com', website: '' });
  });

  test('updates: the list needs the worker, so the free-only page has no form', async ({ page }) => {
    await withoutPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(5);
    await expect(page.locator('.updates')).toHaveCount(0);
  });

  test('confirmation link: posts the token, says subscribed, and the token leaves the address bar', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/?confirm=abc.123.sig');
    await expect(page.locator('#premium-status')).toContainText('You are subscribed');
    expect(bodyOf(seen, '/v1/subscribe/confirm')).toEqual({ token: 'abc.123.sig' });
    expect(page.url()).not.toContain('confirm=');
  });

  test('unsubscribe link: posts the token; an old or broken link says so', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/?unsubscribe=tok');
    await expect(page.locator('#premium-status')).toContainText('You are unsubscribed');
    expect(bodyOf(seen, '/v1/unsubscribe')).toEqual({ token: 'tok' });

    await page.unroute('**/v1/unsubscribe');
    await mockNetwork(page, { mail: { '/v1/unsubscribe': 400 } });
    await page.goto('/practice/?unsubscribe=old');
    await expect(page.locator('#premium-status')).toContainText('That link did not work');
  });

  test('unlock button in our email activates the key on a new device', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/?license_key=KEY-GOOD&utm_source=email&utm_medium=welcome');
    await expect(page.locator('#premium-status')).toContainText('Premium is unlocked');
    expect(seen.filter(s => s.path === '/v1/activate')).toHaveLength(1);
    expect(page.url()).not.toContain('license_key');
  });

  test('unlock button on a device where the key is already active does not use another activation', async ({ page }) => {
    await withPremium(page);
    await storeLicense(page);
    const seen = await mockNetwork(page);
    await page.goto(`/practice/?license_key=${GOOD.key}&utm_source=email&utm_medium=welcome`);
    await expect(page.locator('#premium-status')).toContainText('already active on this device');
    expect(seen.filter(s => s.path === '/v1/activate')).toHaveLength(0);
  });
});
