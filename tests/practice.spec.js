const { test, expect } = require('@playwright/test');

// The practice page reads the free banks from GitHub Pages and Premium from the cert-prep-api worker.
// Both are mocked here, so the tests need no network and no real license.
const FREE = 'https://paullarionov.github.io/claude-certified-architect/exams';
const API = 'https://api.test';
const CHECKOUT = 'https://checkout.dodopayments.com/buy/pdt_test';
const CODES = ['ccao-f', 'ccdv-f', 'ccdv-p', 'ccar-f', 'ccar-p'];
const GOOD = { key: 'KEY-GOOD', instance: 'lki_1', sig: 'S'.repeat(43) };

function question(code, n) {
  const id = `${code}-${String(n).padStart(3, '0')}`;
  return {
    id, domain: n % 2 ? 'd1' : 'd2',
    scenario: `Scenario for ${id}.`, question: `Question ${id}?`,
    options: { A: 'Right', B: 'Wrong one', C: 'Wrong two', D: 'Wrong three' }, answer: 'A',
    explanations: { A: 'Because.', B: 'No.', C: 'No.', D: 'No.' },
    sources: [{ url: 'https://platform.claude.com/docs/en/intro.md', section: 'Intro' }],
    verified_on: '2026-12-21', status: 'ai-checked', volatile: false,
  };
}

function bank(code, from, count) {
  return {
    exam: code, title: `Exam ${code}`, lang: 'en',
    blueprint: { version: '2026-12-01', source: 'https://example.com/guide.pdf', domains: [{ id: 'd1', name: 'Domain one', weight: 50 }, { id: 'd2', name: 'Domain two', weight: 50 }] },
    questions: Array.from({ length: count }, (_, i) => question(code, from + i)),
  };
}

/** Mocks GitHub Pages and the worker; returns the requests the worker saw. */
async function mockNetwork(page, { keys = { 'KEY-GOOD': 'ok' }, bankStatus = 200 } = {}) {
  const seen = [];
  await page.route(`${FREE}/**`, route => {
    const code = /exams\/([a-z]{4}-[fp])\//.exec(route.request().url())[1];
    return route.fulfill({ json: bank(code, 1, 50), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.route(`${API}/**`, async route => {
    const req = route.request(), path = new URL(req.url()).pathname;
    seen.push({ path, headers: req.headers(), body: req.postData() });
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (path === '/v1/catalog') return route.fulfill({ json: { exams: Object.fromEntries(CODES.map(c => [c, 100])) }, headers: cors });
    if (path === '/v1/activate') {
      const result = keys[JSON.parse(req.postData()).license_key];
      if (result === 'ok') return route.fulfill({ json: { instance_id: GOOD.instance, sig: GOOD.sig }, headers: cors });
      return route.fulfill({ status: 404, json: { error: result || 'invalid_key' }, headers: cors });
    }
    if (path === '/v1/deactivate') return route.fulfill({ json: { ok: true }, headers: cors });
    const m = /^\/v1\/bank\/([a-z]{4}-[fp])$/.exec(path);
    if (m) {
      if (bankStatus !== 200) return route.fulfill({ status: bankStatus, json: { error: 'inactive_key' }, headers: cors });
      return route.fulfill({ json: bank(m[1], 101, 100), headers: cors });
    }
    return route.fulfill({ status: 404, json: {}, headers: cors });
  });
  return seen;
}

const withoutPremium = page => page.addInitScript(() => { window.PREMIUM_CONFIG = { api: '', checkout: '' }; });
const withPremium = page => page.addInitScript(cfg => { window.PREMIUM_CONFIG = cfg; }, { api: API, checkout: CHECKOUT });
const storeLicense = page => page.addInitScript(lic => { localStorage.setItem('claude-cert-practice:license', JSON.stringify(lic)); }, GOOD);

test.describe('practice page', () => {
  test('free mode: five exams, no offer, a question can be answered', async ({ page }) => {
    const errors = [];
    page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(5);
    await expect(page.locator('.exam-row').first()).toContainText('50 practice questions');
    await expect(page.locator('.premium')).toHaveCount(0);
    await expect(page.locator('nav.navbar')).toHaveCount(1);

    await page.locator('.exam-row a').first().click();
    await page.getByRole('button', { name: /Start practice/ }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.locator('.verdict')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('offer: price, counts from the catalog, checkout link returns to this page', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/');
    const panel = page.locator('.premium');
    await expect(panel).toContainText('$29 once');
    await expect(panel).toContainText('500 more scenario questions');
    await expect(panel.locator('.guarantee')).toContainText('10-day money-back guarantee');
    await expect(panel.locator('.guarantee a')).toHaveAttribute('href', /^mailto:support@claude-guides\.com/);
    const href = await page.locator('#buy').getAttribute('href');
    const url = new URL(href);
    expect(url.origin + url.pathname).toBe(CHECKOUT);
    expect(url.searchParams.get('redirect_url')).toMatch(/\/practice\/$/);
  });

  test('Dodo redirect with license_key unlocks Premium and clears the key from the address', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/?payment_id=pay_1&status=succeeded&license_key=KEY-GOOD&email=a%40b.c');
    await expect(page.locator('#premium-status')).toContainText('Premium is unlocked');
    expect(page.url()).not.toContain('license_key');
    expect(page.url()).not.toContain('email');
    await expect(page.locator('.exam-row').first()).toContainText('150 practice questions (100 Premium)');
    const bankCall = seen.find(s => s.path === '/v1/bank/ccao-f' && s.headers['x-license-key']);
    expect(bankCall.headers['x-license-sig']).toBe(GOOD.sig);

    // The bigger bank brings a full-length mock exam in the real format: 70 questions in 120 minutes.
    await page.locator('.exam-row a').first().click();
    const full = page.locator('label.check', { hasText: '70 questions, full length' });
    await expect(full).toBeVisible();
    await expect(full).toContainText('120 min');
    // A reload keeps Premium: the license is stored on this device.
    await page.goto('/practice/');
    await expect(page.locator('.notice')).toContainText('is active on this device: 500 extra questions');
  });

  test('a wrong key shows why and stays locked', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page, { keys: { 'KEY-FULL': 'limit_reached' } });
    await page.goto('/practice/');
    await page.getByText('I already have a license key').click();
    await page.getByLabel('License key from your purchase email').fill('KEY-FULL');
    await page.getByRole('button', { name: 'Unlock' }).click();
    await expect(page.locator('#premium-status')).toContainText('maximum number of devices');
    await expect(page.locator('#buy')).toBeVisible();
  });

  test('a revoked license falls back to the free questions and is forgotten', async ({ page }) => {
    await withPremium(page);
    await storeLicense(page);
    await mockNetwork(page, { bankStatus: 403 });
    await page.goto('/practice/');
    await expect(page.locator('#premium-status')).toContainText('no longer active');
    await expect(page.locator('.exam-row').first()).toContainText('50 practice questions');
    expect(await page.evaluate(() => localStorage.getItem('claude-cert-practice:license'))).toBeNull();
  });

  test('remove from this device frees the slot and shows the offer again', async ({ page }) => {
    await withPremium(page);
    await storeLicense(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/');
    await page.getByRole('button', { name: 'Remove from this device' }).click();
    await page.getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.locator('#buy')).toBeVisible();
    const call = seen.find(s => s.path === '/v1/deactivate');
    expect(JSON.parse(call.body)).toEqual({ license_key: GOOD.key, instance_id: GOOD.instance, sig: GOOD.sig });
  });

  test('exam mode keeps the real pace: 20 questions of a 70-question exam get 34 minutes', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccao-f');
    await expect(page.locator('label.check', { hasText: /^20 questions/ })).toContainText('34 min');
  });

  test('save for review, practice only saved, readiness and the weakest-domain drill', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccao-f');
    await expect(page.locator('.readiness')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: /Only saved for review/ })).toBeDisabled();
    await page.getByRole('button', { name: /Start practice/ }).click();

    for (let i = 0; i < 10; i++) {
      // Right answers (A) in the first half, wrong ones after: the readiness then has something to rank.
      await page.locator('label.opt').nth(i < 5 ? 0 : 1).click();
      await page.getByRole('button', { name: 'Check answer' }).click();
      if (i === 0) {
        const ask = page.getByRole('link', { name: /Ask Claude about this question/ });
        const href = await ask.getAttribute('href');
        expect(href.startsWith('https://claude.ai/new?q=')).toBe(true);
        expect(decodeURIComponent(href)).toContain('Correct answer: A');
        await page.getByRole('button', { name: 'Save for review' }).click();
        await expect(page.locator('#flag')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.flagged')).toContainText('Saved for review');
      }
      await page.getByRole('button', { name: i === 9 ? /Next question|See results/ : 'Next question' }).click();
    }

    await page.goto('/practice/#/ccao-f');
    const ready = page.locator('.readiness');
    await expect(ready).toContainText('Your readiness');
    await expect(ready).toContainText('weighted by domain');
    await expect(ready.locator('.domain-list li')).toHaveCount(2);

    await page.getByRole('radio', { name: /Only saved for review/ }).check();
    await expect(page.getByRole('button', { name: /Start practice/ })).toHaveText('Start practice (1 question)');
    await page.getByRole('radio', { name: /Only missed on the last try/ }).check();
    await expect(page.getByRole('button', { name: /Start practice/ })).toHaveText('Start practice (5 questions)');

    await ready.getByRole('button', { name: /Drill your weakest domain/ }).click();
    await page.getByRole('button', { name: 'Start drill' }).click();   // replaces the unfinished session
    await expect(page.locator('.session-name')).toContainText('Practice');
  });
});
