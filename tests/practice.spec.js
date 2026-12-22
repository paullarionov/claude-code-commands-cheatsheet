const { test, expect } = require('@playwright/test');

// The practice page reads the free banks from GitHub Pages and Premium from the cert-prep-api worker.
// Both are mocked here, so the tests need no network and no real license.
const FREE = 'https://paullarionov.github.io/claude-certified-architect/exams';
const API = 'https://cert-prep-api.paul-larionov.workers.dev';   // the real address, so the page's CSP is tested too; every call is mocked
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
    await expect(panel.locator('.guarantee a[href^="mailto:"]')).toHaveAttribute('href', /^mailto:support@claude-guides\.com/);
    await expect(panel.getByRole('link', { name: 'Refund policy' })).toHaveAttribute('href', '/refund.html');
    await expect(panel).toContainText('up to 3 browsers or devices');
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
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await expect(page.locator('#premium-status')).toContainText('maximum number of devices');
    await expect(page.locator('#buy')).toBeVisible();
  });

  test('funnel: a short strip above the exams, the full offer below them, the key form one click away', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/');
    await expect(page.locator('.premium-strip')).toContainText('500 harder questions and full-length mock exams');
    const order = await page.evaluate(() => [...document.querySelectorAll('.premium-strip, .exam-row, section.premium')]
      .map(el => el.matches('.premium-strip') ? 'strip' : el.matches('.exam-row') ? 'exam' : 'offer'));
    expect(order).toEqual(['strip', 'exam', 'exam', 'exam', 'exam', 'exam', 'offer']);

    await page.locator('.premium-strip').getByRole('button', { name: /See what.s included/ }).click();
    await expect(page.locator('#premium-title')).toBeFocused();
    await page.locator('#have-key').click();   // the footer link, for buyers coming back
    await expect(page.locator('#license-key')).toBeFocused();
  });

  test('links from the rest of the site land on the offer', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#premium');
    await expect(page.locator('#premium-title')).toBeFocused();
    expect(new URL(page.url()).hash).toBe('#/');
  });

  test('exam page: what Premium adds, a locked full-length exam, and the key button', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    await expect(page.locator('.notice', { hasText: 'Premium adds 100 harder questions to this exam' }))
      .toContainText('enough for a full-length mock exam of 70 questions in 120 minutes');
    const locked = page.locator('label.check.locked');
    await expect(locked).toContainText('70 questions, full length · with Premium');
    await expect(locked.locator('input')).toBeDisabled();
    await expect(locked.getByRole('link', { name: 'with Premium' })).toHaveAttribute('href', /^https:\/\/checkout\.dodopayments\.com\//);
    await page.getByRole('button', { name: 'I have a license key' }).click();
    await expect(page.locator('#license-key')).toBeFocused();
  });

  test('results offer free users a harder set', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    await page.getByRole('button', { name: /Start practice/ }).click();
    for (let i = 0; i < 3; i++) {
      await page.locator('label.opt').first().click();
      await page.getByRole('button', { name: 'Check answer' }).click();
      await page.getByRole('button', { name: 'Next question' }).click();
    }
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Finish' }).click();
    const offer = page.locator('.premium.offer');
    await expect(offer).toContainText('Ready for a harder CCAO-F set?');
    await expect(offer).toContainText('You have tried 3 of the 50 free CCAO-F questions. Premium adds 100 harder ones');
    await expect(offer.getByRole('link', { name: 'Get Premium for $29' })).toBeVisible();
  });

  test('back from checkout without a key: thanks on success, a clear message otherwise', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/?payment_id=pay_1&status=succeeded&email=a%40b.c');
    await expect(page.locator('#premium-status')).toContainText('Your payment went through');
    expect(page.url()).not.toContain('email');
    await page.goto('/practice/?payment_id=pay_2&status=failed');
    await expect(page.locator('#premium-status')).toContainText('The payment was not completed');
    expect(page.url()).not.toContain('status');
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

  test('spaced repetition: misses are due at once, right answers come back later', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await storeHistory(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row').first().locator('.due')).toHaveText('2 questions due for review');

    await page.goto('/practice/#/ccao-f');
    await expect(page.getByRole('radio', { name: /Only due for review/ })).toBeEnabled();
    await page.getByRole('radio', { name: /Only due for review/ }).check();
    await expect(page.getByRole('button', { name: /Start practice/ })).toHaveText('Start practice (2 questions)');

    await page.getByRole('button', { name: 'Review 2 due questions' }).click();
    for (let i = 0; i < 2; i++) {
      await page.locator('label.opt').first().click();   // A is right
      await page.getByRole('button', { name: 'Check answer' }).click();
      await page.getByRole('button', { name: /Next question|See results/ }).click();
    }
    const history = await page.evaluate(() => JSON.parse(localStorage.getItem('claude-cert-practice:history')));
    expect(history['ccao-f-001'].streak).toBe(2);   // was 1 right in a row: next review in 3 days
    expect(history['ccao-f-003'].streak).toBe(1);   // was a miss: next review tomorrow
    await page.goto('/practice/#/ccao-f');
    await expect(page.locator('.readiness')).toContainText('Nothing is due for review right now');
  });

  test('progress moves to another device through a file, merged by the later answer', async ({ page, browser }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await storeHistory(page);
    await page.addInitScript(() => localStorage.setItem('claude-cert-practice:stars', JSON.stringify({ 'ccao-f-002': true })));
    await page.goto('/practice/');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save progress to a file' }).click()]);
    expect(file.suggestedFilename()).toMatch(/^claude-cert-progress-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(require('fs').readFileSync(await file.path(), 'utf8'));
    expect(data.app).toBe('claude-cert-practice');
    expect(Object.keys(data.history)).toHaveLength(3);
    expect(data.stars).toEqual({ 'ccao-f-002': true });

    // The other device already answered ccao-f-001, later than the file did: that answer stays.
    const other = await browser.newPage({ serviceWorkers: 'block' });
    await mockNetwork(other);
    await withoutPremium(other);
    await other.addInitScript(() => localStorage.setItem('claude-cert-practice:history',
      JSON.stringify({ 'ccao-f-001': { ok: false, at: Date.now(), streak: 0 } })));
    await other.goto('/practice/');
    await other.locator('#import-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
    await expect(other.locator('dialog')).toContainText('This is not a progress file');
    await other.getByRole('button', { name: 'OK' }).click();

    await other.locator('#import-file').setInputFiles(await file.path());
    await expect(other.locator('dialog')).toContainText('Added 2 answers and 1 saved question');
    await other.getByRole('button', { name: 'OK' }).click();
    const merged = await other.evaluate(() => JSON.parse(localStorage.getItem('claude-cert-practice:history')));
    expect(merged['ccao-f-001'].ok).toBe(false);
    expect(Object.keys(merged)).toHaveLength(3);
    await expect(other.locator('.exam-row').first().locator('.due')).toHaveText('2 questions due for review');
    await other.close();
  });
});

// Two days ago: 001 right once (due after 1 day), 002 right twice (due after 3 days). Just now: 003 missed (due at once).
const storeHistory = page => page.addInitScript(() => {
  if (localStorage.getItem('claude-cert-practice:history')) return;   // a reload keeps what the test answered
  const ago = Date.now() - 2 * 24 * 60 * 60 * 1000;
  localStorage.setItem('claude-cert-practice:history', JSON.stringify({
    'ccao-f-001': { ok: true, at: ago, streak: 1 },
    'ccao-f-002': { ok: true, at: ago, streak: 2 },
    'ccao-f-003': { ok: false, at: Date.now(), streak: 0 },
  }));
});

test.describe('practice page offline', () => {
  test.use({ serviceWorkers: 'allow' });

  test('after one visit the page and the free banks load without a network', async ({ page, context }) => {
    await context.route(`${FREE}/**`, route => {
      const code = /exams\/([a-z]{4}-[fp])\//.exec(route.request().url())[1];
      return route.fulfill({ json: bank(code, 1, 50), headers: { 'access-control-allow-origin': '*' } });
    });
    await withoutPremium(page);
    await page.goto('/practice/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // now the worker controls the page and keeps what it fetches
    await expect(page.locator('.exam-row')).toHaveCount(5);
    await expect.poll(() => page.evaluate(async url => !!(await caches.match(url)), `${FREE}/ccar-p/questions.en.json`)).toBe(true);

    await context.unroute(`${FREE}/**`);
    await context.route(`${FREE}/**`, route => route.abort('internetdisconnected'));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.exam-row')).toHaveCount(5);
    await expect(page.locator('.exam-row').first()).toContainText('50 practice questions');
  });
});

test.describe('the site leads into the practice page', () => {
  test('home: Premium in the hero, every exam links to its practice test', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.hero .premium-note a')).toHaveAttribute('href', '/practice/#premium');
    await expect(page.locator('.hero .premium-note')).toContainText('$29 once, 10-day money-back guarantee');
    for (const code of CODES) await expect(page.locator(`a[href="/practice/#/${code}"]`)).toHaveCount(1);
  });

  test('social proof: real numbers and a quote anyone can check', async ({ page }) => {
    await page.goto('/');
    const proof = page.locator('section.proof');
    await expect(proof.locator('.proof-stat')).toHaveCount(4);
    await expect(proof.locator('a[href$="/stargazers"]')).toContainText('stars on GitHub');
    await expect(proof.locator('figcaption a')).toHaveAttribute('href', 'https://github.com/paullarionov/claude-certified-architect/issues/51');
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/');
    await expect(page.locator('.premium .proof a')).toHaveAttribute('href', /issues\/51$/);
  });

  test('the practice-questions post hides answers and ends with a way into the practice test', async ({ page }) => {
    await page.goto('/blog/claude-certified-architect-practice-questions.html');
    const answers = page.locator('details.answer');
    await expect(answers).toHaveCount(10);
    await expect(answers.first().locator('p')).toBeHidden();
    await answers.first().locator('summary').click();
    await expect(answers.first()).toContainText('Answer: B.');
    await expect(page.locator('.cta a')).toHaveAttribute('href', '/practice/#/ccar-f');
  });
});

test.describe('cookieless analytics', () => {
  // The site is served as claude-guides.com from the local files, and PostHog's loader is replaced by one
  // that leaves the snippet's queue in place, so the test can read every call the page made.
  async function asLiveSite(page, baseURL) {
    await page.route('https://claude-guides.com/**', async route => {
      const url = new URL(route.request().url());
      return route.fulfill({ response: await route.fetch({ url: baseURL + url.pathname + url.search }) });
    });
    await page.route('https://us-assets.i.posthog.com/**', route => route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'window.__phLoaded = true;' }));
    await page.route('https://us.i.posthog.com/**', route => route.fulfill({ json: {} }));
  }
  const calls = page => page.evaluate(() => Array.from(window.posthog || []).map(call => JSON.parse(JSON.stringify(call))));

  test('runs only on the live site, without cookies, and records the funnel without personal data', async ({ page, baseURL, context }) => {
    await asLiveSite(page, baseURL);
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/?payment_id=pay_1&status=succeeded&license_key=KEY-GOOD&email=a%40b.c');
    await expect(page.locator('#premium-status')).toContainText('Premium is unlocked');
    await expect.poll(() => page.evaluate(() => window.__phLoaded)).toBe(true);

    const [, config] = await page.evaluate(() => window.posthog._i[0]);
    expect(config.cookieless_mode).toBe('always');
    expect(config.disable_session_recording).toBe(true);
    let seen = await calls(page);
    const event = name => seen.find(call => call[0] === 'capture' && call[1] === name);
    expect(event('checkout_returned')[2]).toEqual({ status: 'succeeded', with_key: true });
    expect(event('license_activated')).toBeTruthy();
    expect(JSON.stringify(seen)).not.toContain('KEY-GOOD');
    expect(JSON.stringify(seen)).not.toContain('a@b.c');

    await page.goto('https://claude-guides.com/practice/#/ccao-f');
    await page.getByRole('button', { name: /Start practice/ }).click();
    seen = await calls(page);
    expect(seen.find(call => call[1] === 'session_started')[2]).toEqual({ exam: 'ccao-f', mode: 'practice', questions: 150, premium: true });
    expect(await context.cookies('https://claude-guides.com')).toEqual([]);
  });

  test('a buy click names where it came from', async ({ page, baseURL }) => {
    await asLiveSite(page, baseURL);
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/');
    await page.locator('#buy').evaluate(link => link.addEventListener('click', event => event.preventDefault()));   // stay on the page
    await page.locator('#buy').click();
    expect(await calls(page)).toContainEqual(['capture', 'checkout_clicked', { placement: 'offer' }, { transport: 'sendBeacon' }]);
  });

  test('local copies of the site send nothing', async ({ page }) => {
    const posthog = [];
    page.on('request', request => /posthog\.com/.test(request.url()) && posthog.push(request.url()));
    await mockNetwork(page);
    await withPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(5);
    await page.goto('/');
    expect(await page.evaluate(() => typeof window.posthog)).toBe('undefined');
    expect(posthog).toEqual([]);
  });
});
