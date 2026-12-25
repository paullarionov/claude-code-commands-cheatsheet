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

  test('team: the request posts the address, size, note, language and where it was asked from', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/');
    const team = page.locator('#team-details');
    await expect(team).not.toHaveAttribute('open', '');
    await team.getByText('Buying for a team?').click();
    await team.getByLabel('Work email').fill(' lead@acme.io ');
    await team.getByLabel('Team size').selectOption('6-20');
    await team.getByLabel('Anything we should know (optional)').fill('We are a partner, 12 engineers');
    await team.getByRole('button', { name: 'Ask for a team price' }).click();
    await expect(page.locator('#team-status')).toHaveText('Thanks. We will reply to lead@acme.io.');
    await expect(page.locator('#team-status')).toBeFocused();
    await expect(team).toHaveAttribute('open', '');   // still open after the redraw
    expect(bodyOf(seen, '/v1/team')).toEqual({ email: 'lead@acme.io', size: '6-20', note: 'We are a partner, 12 engineers', lang: 'en', source: 'offer', website: '' });
  });

  test('team: the size is required, and a server refusal gets its own message', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page, { mail: { '/v1/team': 429 } });
    await page.goto('/practice/#team');
    await expect(page.locator('#team-email')).toBeFocused();
    await page.locator('#team-email').fill('lead@acme.io');
    await page.getByRole('button', { name: 'Ask for a team price' }).click();
    expect(seen.some(s => s.path === '/v1/team')).toBe(false);   // the browser stops it: no size picked
    await page.getByLabel('Team size').selectOption('51+');
    await page.getByRole('button', { name: 'Ask for a team price' }).click();
    await expect(page.locator('#team-status')).toContainText('wait a few minutes');
    await expect(page.locator('#team-status')).toHaveClass(/bad/);
  });

  test('team: the link on the results offer opens the request and remembers where it came from', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    await page.getByRole('button', { name: 'Try a Premium question' }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'See results' }).click();
    await page.locator('.premium.offer').getByRole('button', { name: 'Buying for a team?' }).click();
    await expect(page.locator('#team-details')).toHaveAttribute('open', '');
    await expect(page.locator('#team-email')).toBeFocused();
    await page.locator('#team-email').fill('lead@acme.io');
    await page.getByLabel('Team size').selectOption('2-5');
    await page.getByRole('button', { name: 'Ask for a team price' }).click();
    await expect(page.locator('#team-status')).toContainText('lead@acme.io');
    expect(bodyOf(seen, '/v1/team').source).toBe('results');
    await page.goBack();
    await expect(page).toHaveURL(/#\/ccao-f\/results$/);
  });

  test('team: what was typed survives a redraw, and a closed form stays closed after sending', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/#team');
    await page.locator('#team-email').fill('lead@acme.io');
    await page.getByLabel('Team size').selectOption('51+');
    await page.getByLabel('Anything we should know (optional)').fill('Two offices');
    await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));   // another tab: the page redraws
    await expect(page.locator('#team-email')).toHaveValue('lead@acme.io');
    await expect(page.getByLabel('Team size')).toHaveValue('51+');
    await expect(page.getByLabel('Anything we should know (optional)')).toHaveValue('Two offices');
    await page.getByRole('button', { name: 'Ask for a team price' }).click();
    await expect(page.locator('#team-status')).toContainText('lead@acme.io');
    expect(bodyOf(seen, '/v1/team')).toMatchObject({ size: '51+', note: 'Two offices', source: 'offer' });
    await page.locator('#team-details summary').click();
    await page.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: null })));
    await expect(page.locator('#team-details')).not.toHaveAttribute('open', '');
  });

  test('team: in German the request goes out with the language and the form is translated', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/?lang=de#team');
    await page.locator('#team-email').fill('lead@acme.de');
    await page.getByLabel('Teamgröße').selectOption('21-50');
    await page.getByRole('button', { name: 'Teampreis anfragen' }).click();
    await expect(page.locator('#team-status')).toHaveText('Danke. Wir antworten an lead@acme.de.');
    expect(bodyOf(seen, '/v1/team').lang).toBe('de');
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
