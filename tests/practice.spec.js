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

// The CCAR-F practical test is served from copies of the study guide's own files (tests/fixtures/ccar-f-practical).
// A language without a copy gets a 404, as on GitHub Pages for a language the guide has not translated.
const PRACTICAL_URL = /\/exams\/ccar-f\/practical\/questions\.([a-z-]+)\.json$/;
function practicalFixture(lang) {
  const file = require('node:path').join(__dirname, 'fixtures/ccar-f-practical', `questions.${lang}.json`);
  return require('node:fs').existsSync(file) ? JSON.parse(require('node:fs').readFileSync(file, 'utf8')) : null;
}

/** Answers a request for a free bank on GitHub Pages: a generated exam bank, or the practical test. */
function serveFree(route) {
  const url = route.request().url(), headers = { 'access-control-allow-origin': '*' };
  const practical = PRACTICAL_URL.exec(url);
  if (practical) {
    const json = practicalFixture(practical[1]);
    return json ? route.fulfill({ json, headers }) : route.fulfill({ status: 404, body: 'Not found', headers });
  }
  const code = /exams\/([a-z]{4}-[fp])\//.exec(url)[1];
  return route.fulfill({ json: bank(code, 1, 50), headers });
}

/** Mocks GitHub Pages and the worker; returns the requests the worker saw. */
async function mockNetwork(page, { keys = { 'KEY-GOOD': 'ok' }, bankStatus = 200 } = {}) {
  const seen = [];
  await page.route(`${FREE}/**`, serveFree);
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
  test('free mode: five exams and the practical test, no offer, a question can be answered', async ({ page }) => {
    const errors = [];
    page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row:not(.practical-row)')).toHaveCount(5);
    await expect(page.locator('.exam-row').last()).toHaveClass(/practical-row/);   // right after the exams
    await expect(page.locator('.practical-row')).toContainText('CCAR-F Practical test');
    await expect(page.locator('.practical-row')).toContainText('60 questions in English');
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
      .map(el => el.matches('.premium-strip') ? 'strip' : el.matches('.practical-row') ? 'practical' : el.matches('.exam-row') ? 'exam' : 'offer'));
    expect(order).toEqual(['strip', 'exam', 'exam', 'exam', 'exam', 'exam', 'practical', 'offer']);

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
    await context.route(`${FREE}/**`, serveFree);
    await withoutPremium(page);
    await page.goto('/practice/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // now the worker controls the page and keeps what it fetches
    await expect(page.locator('.exam-row')).toHaveCount(6);
    await expect.poll(() => page.evaluate(async url => !!(await caches.match(url)), `${FREE}/ccar-p/questions.en.json`)).toBe(true);
    await expect.poll(() => page.evaluate(async url => !!(await caches.match(url)), `${FREE}/ccar-f/practical/questions.en.json`)).toBe(true);

    await context.unroute(`${FREE}/**`);
    await context.route(`${FREE}/**`, route => route.abort('internetdisconnected'));
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.exam-row')).toHaveCount(6);
    await expect(page.locator('.exam-row').first()).toContainText('50 practice questions');
    await expect(page.locator('.practical-row')).toContainText('60 questions in English');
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
    expect(seen.find(call => call[1] === 'session_started')[2]).toEqual({ exam: 'ccao-f', mode: 'practice', questions: 150, premium: true, lang: 'en' });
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

  test('practical test sessions name the set and the interface language, not its text', async ({ page, baseURL }) => {
    await asLiveSite(page, baseURL);
    await withoutPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/?lang=ru#/ccar-f-practical');
    await expect.poll(() => page.evaluate(() => window.__phLoaded)).toBe(true);
    await page.locator('form:has(input[name=size]) input[value="10"]').check();
    await page.locator('form:has(input[name=size]) button[type=submit]').click();
    await page.locator('#end').click();
    await page.locator('#dialog .btn.primary').click();
    await expect(page.locator('.score')).toBeVisible();
    const seen = await calls(page);
    expect(seen.find(call => call[1] === 'session_started')[2]).toEqual({ exam: 'ccar-f-practical', mode: 'exam', questions: 10, premium: false, lang: 'ru' });
    expect(seen.find(call => call[1] === 'session_finished')[2]).toEqual({ exam: 'ccar-f-practical', mode: 'exam', answered: 10, percent: 0, timed_out: false, premium: false, lang: 'ru' });
  });

  test('local copies of the site send nothing', async ({ page }) => {
    const posthog = [];
    page.on('request', request => /posthog\.com/.test(request.url()) && posthog.push(request.url()));
    await mockNetwork(page);
    await withPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(6);
    await page.goto('/');
    expect(await page.evaluate(() => typeof window.posthog)).toBe('undefined');
    expect(posthog).toEqual([]);
  });
});

test.describe('practice page languages', () => {
  const LANGS = ['en', 'ar', 'de', 'es', 'fr', 'he', 'hi', 'it', 'ja', 'ko', 'pt-br', 'ru', 'tr', 'uk', 'ur', 'vi', 'zh', 'zh-tw'];
  // A test-only dictionary: a few keys, so the rest show how a missing key falls back to English.
  const FAKE_RU = {
    'home-title': 'Вопросы для подготовки',
    'home-n-questions': { one: '{n} вопрос', few: '{n} вопроса', many: '{n} вопросов', other: '{n} вопроса' },
    'footer-export': 'Сохранить прогресс в файл',
  };
  async function fakeDict(page, code, json) {
    const asked = [];
    await page.route(`**/practice/i18n/${code}.json`, route => { asked.push(route.request().url()); return route.fulfill({ json }); });
    return asked;
  }

  test('?lang=ru switches the page, keeps the other parameters and the hash, and falls back to English per key', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await fakeDict(page, 'ru', FAKE_RU);
    await page.goto('/practice/?utm_source=x&lang=ru#/');
    await expect(page.locator('h1')).toHaveText('Вопросы для подготовки');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('.exam-row').first()).toContainText('50 вопросов');   // Intl.PluralRules('ru') picks "many" for 50
    await expect(page.locator('.lede')).toContainText('Scenario questions written from public documentation');   // not in the fake: English
    await expect(page.locator('#export')).toHaveText('Сохранить прогресс в файл');
    await expect(page.locator('#lang-select')).toHaveValue('ru');
    await expect(page.locator('.navbar .logo')).toHaveAttribute('href', '/ru/');
    await expect(page.locator('.navbar a[data-i18n="nav-certification"]')).toHaveAttribute('href', '/ru/');
    const link = page.getByRole('link', { name: /60 CCAR-F questions in Русский/ });
    await expect(link).toHaveAttribute('href', '#/ccar-f-practical');   // the set in Russian, in this trainer
    await expect(page.getByText('The questions and explanations are in English for now.')).toBeVisible();
    const url = new URL(page.url());
    expect(url.searchParams.has('lang')).toBe(false);
    expect(url.searchParams.get('utm_source')).toBe('x');
    expect(url.hash).toBe('#/');
    expect(await page.evaluate(() => localStorage.getItem('claude-guides:lang'))).toBe('ru');
  });

  test('?lang= and the checkout return in one address both work', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await fakeDict(page, 'ru', FAKE_RU);
    await page.goto('/practice/?lang=ru&payment_id=pay_1&status=succeeded&license_key=KEY-GOOD');
    await expect(page.locator('#premium-status')).toContainText('Premium is unlocked');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    expect(page.url()).not.toContain('lang=');
    expect(page.url()).not.toContain('license_key');
  });

  test('right-to-left languages set dir=rtl, and English sets it back', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await fakeDict(page, 'ar', { 'home-title': 'أسئلة تدريبية' });
    await page.goto('/practice/?lang=ar');
    await expect(page.locator('h1')).toHaveText('أسئلة تدريبية');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.selectOption('#lang-select', 'en');
    await expect(page.locator('h1')).toHaveText('Practice questions for the Claude certification exams');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });

  test('the picker lists every language by its own name, saves the choice and redraws without a reload', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await fakeDict(page, 'ru', FAKE_RU);
    await page.goto('/practice/');
    await expect(page.locator('h1')).toHaveText('Practice questions for the Claude certification exams');
    expect(await page.locator('#lang-select option').evaluateAll(opts => opts.map(o => o.value))).toEqual(LANGS);
    await expect(page.locator('#lang-select option[value="ru"]')).toHaveText('Русский');
    await expect(page.locator('#lang-select option[value="zh-tw"]')).toHaveText('繁體中文');
    await expect(page.locator('#lang-select')).toHaveAccessibleName('Language');

    await page.evaluate(() => { window.stillHere = true; });
    await page.selectOption('#lang-select', 'ru');
    await expect(page.locator('h1')).toHaveText('Вопросы для подготовки');
    expect(await page.evaluate(() => window.stillHere)).toBe(true);   // no reload
    expect(await page.evaluate(() => localStorage.getItem('claude-guides:lang'))).toBe('ru');

    await page.reload();
    await expect(page.locator('h1')).toHaveText('Вопросы для подготовки');
    await expect(page.locator('#lang-select')).toHaveValue('ru');
  });

  test('a language whose dictionary cannot be loaded shows English, silently', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.route('**/practice/i18n/de.json', route => route.abort('internetdisconnected'));
    await page.goto('/practice/?lang=de');
    await expect(page.locator('.exam-row')).toHaveCount(6);
    await expect(page.locator('h1')).toHaveText('Practice questions for the Claude certification exams');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByText('The questions and explanations are in English for now.')).toHaveCount(0);
  });

  test('dictionary text is never parsed as HTML', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await fakeDict(page, 'ru', { 'home-title': '<img src=x onerror="window.pwned=1">{n}' });
    await page.goto('/practice/?lang=ru');
    await expect(page.locator('h1')).toHaveText('<img src=x onerror="window.pwned=1">{n}');
    await expect(page.locator('h1 img')).toHaveCount(0);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
  });

  test('language tags map onto the supported languages', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/');
    const mapped = await page.evaluate(tags => tags.map(tag => normalizeLang(tag)),
      ['ru-RU', 'pt', 'pt-PT', 'pt-BR', 'zh-TW', 'zh-Hant', 'zh-Hant-HK', 'zh-HK', 'zh-CN', 'zh-Hans', 'zh', 'he-IL', 'en-GB', 'nl', '', 'UK']);
    expect(mapped).toEqual(['ru', 'pt-br', 'pt-br', 'pt-br', 'zh-tw', 'zh-tw', 'zh-tw', 'zh-tw', 'zh', 'zh', 'zh', 'he', 'en', null, null, 'uk']);
  });

  test('every key the page uses is in en.json, en.json has no unused keys, and the inline copy matches it', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.resolve(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'practice/index.html'), 'utf8');
    const en = JSON.parse(fs.readFileSync(path.join(root, 'practice/i18n/en.json'), 'utf8'));
    const script = html.replace(/<script type="application\/json" id="i18n-en">[\s\S]*?<\/script>/, '');
    const calls = [...script.matchAll(/\b(t|tp|tn)\(\s*'([^']+)'/g)];   // keys are always literal, so this finds them all
    const used = new Set(calls.map(m => m[2]));
    for (const m of script.matchAll(/data-i18n(?:-alt|-aria-label)?="([^"]+)"/g)) used.add(m[1]);
    expect([...used].filter(key => !(key in en)), 'used in the page but missing from en.json').toEqual([]);
    expect(Object.keys(en).filter(key => !used.has(key)), 'in en.json but never used').toEqual([]);
    // t() gives plain strings; plurals go through tp() (or tn() with a count).
    expect(calls.filter(m => m[1] === 't' && typeof en[m[2]] !== 'string').map(m => m[2]), 't() on a plural key').toEqual([]);
    expect(calls.filter(m => m[1] === 'tp' && typeof en[m[2]] === 'string').map(m => m[2]), 'tp() on a plain key').toEqual([]);
    for (const value of Object.values(en)) if (typeof value !== 'string') expect(typeof value.other).toBe('string');
    const inline = /<script type="application\/json" id="i18n-en">([\s\S]*?)<\/script>/.exec(html)[1];
    expect(JSON.parse(inline)).toEqual(en);
    // The translation checker passes on what is in the repository.
    require('node:child_process').execFileSync('node', [path.join(root, 'scripts/check-practice-i18n.mjs')], { stdio: 'pipe' });
  });
});

test.describe('practice page language from the browser', () => {
  test.use({ locale: 'pt-PT' });

  test('a Portuguese browser gets Brazilian Portuguese when nothing was chosen', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    let asked = 0;
    await page.route('**/practice/i18n/pt-br.json', route => { asked++; return route.fulfill({ json: { 'home-title': 'Questões de prática' } }); });
    await page.goto('/practice/');
    await expect(page.locator('h1')).toHaveText('Questões de prática');
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-br');
    expect(asked).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('claude-guides:lang'))).toBeNull();   // a guess is not a choice
  });
});

test.describe('CCAR-F practical test', () => {
  const en = practicalFixture('en'), ru = practicalFixture('ru'), ptbr = practicalFixture('pt-br');
  const byId = (set, id) => set.questions.find(q => q.id === id);
  // The question on screen and its right answer, read from the page's own state.
  const shown = page => page.evaluate(() => {
    const id = saved.session.items[saved.session.pos].id;
    return { id, answer: questionsById.get(id).answer };
  });
  const practiceForm = page => page.locator('form:has(input[name=set])');
  const examForm = page => page.locator('form:has(input[name=size])');
  async function bankRequests(page) {
    const asked = [];
    page.on('request', request => PRACTICAL_URL.test(request.url()) && asked.push(PRACTICAL_URL.exec(request.url())[1]));
    return asked;
  }

  test('in Russian: the row, the page and the questions come in Russian, and the note links to the set', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    const asked = await bankRequests(page);
    await page.goto('/practice/?lang=ru');
    const row = page.locator('.practical-row');
    await expect(row).toContainText('CCAR-F Практический тест');
    await expect(row).toContainText('60 вопросов, язык: Русский');
    await expect(page.locator('a[href="#/ccar-f-practical"]', { hasText: 'практический тест из 60 вопросов' })).toBeVisible();
    expect(asked).toEqual(['ru']);
    expect(await page.locator('a[href*="github.io"]', { hasText: /практический/i }).count()).toBe(0);

    await row.locator('h2 a').click();
    await expect(page).toHaveURL(/#\/ccar-f-practical$/);
    await expect(page).toHaveTitle(/CCAR-F Практический тест/);
    await expect(page.locator('h1')).toContainText('Практический тест');
    await expect(page.locator('.lede')).toContainText('60 вопросов по реальным сценариям, язык: Русский');
    await expect(page.locator('h2', { hasText: 'Структура экзамена' })).toHaveCount(0);   // no blueprint
    await expect(practiceForm(page).locator('fieldset input[type=checkbox]')).toHaveCount(0);   // no domain picker

    await practiceForm(page).locator('button[type=submit]').click();
    const { id } = await shown(page);
    await expect(page.locator('.q-head .muted')).toHaveText(byId(ru, id).topic);
    await expect(page.locator('.scenario')).toContainText(byId(ru, id).scenario.slice(0, 40));
    await expect(page.locator('.scenario')).toHaveAttribute('lang', 'ru');   // the question text is marked with its own language
  });

  test('in German, which the study guide does not have, the set is in English', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    const asked = await bankRequests(page);
    await page.goto('/practice/?lang=de');
    const row = page.locator('.practical-row');
    await expect(row).toContainText('Praxistest');
    await expect(row).toContainText('English');
    expect(asked).toEqual(['en']);   // German is not asked for: the guide has no German copy
    // The note does not offer a German practical test that does not exist.
    await expect(page.locator('main a[href="#/ccar-f-practical"]')).toHaveCount(1);   // only the row itself

    await page.goto('/practice/?lang=de#/ccar-f-practical');
    await practiceForm(page).locator('button[type=submit]').click();
    const { id } = await shown(page);
    await expect(page.locator('.q-head .muted')).toHaveText(byId(en, id).topic);
    await expect(page.locator('.scenario')).toHaveAttribute('lang', 'en');
  });

  test('on a right-to-left page the English questions keep left-to-right text', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/?lang=ar#/ccar-f-practical');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await practiceForm(page).locator('button[type=submit]').click();
    for (const selector of ['.scenario', '#answers legend', 'label.opt span:last-child']) {
      await expect(page.locator(selector).first()).toHaveAttribute('dir', 'ltr');
    }
  });

  test('switching the language loads the set in the new language and keeps the question on screen', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    const asked = await bankRequests(page);
    await page.goto('/practice/#/ccar-f-practical');
    await practiceForm(page).locator('button[type=submit]').click();
    const { id } = await shown(page);
    await expect(page.locator('.q-head .muted')).toHaveText(byId(en, id).topic);

    await page.locator('#lang-select').selectOption('ru');
    await expect(page.locator('.q-head .muted')).toHaveText(byId(ru, id).topic);
    expect((await shown(page)).id).toBe(id);
    await page.locator('#lang-select').selectOption('en');
    await expect(page.locator('.q-head .muted')).toHaveText(byId(en, id).topic);
    expect(asked).toEqual(['en', 'ru', 'en']);
  });

  test('a practice answer shows the explanation under the right option only, without sources or a check date', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccar-f-practical');
    await practiceForm(page).locator('button[type=submit]').click();
    const { id, answer } = await shown(page);
    const wrong = ['A', 'B', 'C', 'D'].find(letter => letter !== answer);
    await page.locator('label.opt', { has: page.locator(`#opt-${wrong}`) }).click();
    await page.getByRole('button', { name: 'Check answer' }).click();

    await expect(page.locator('.verdict')).toHaveClass(/bad/);
    const review = page.locator('.review');
    await expect(review.locator('.why')).toHaveCount(1);
    await expect(review.locator('li.is-correct .why')).toHaveText(byId(en, id).explanation.replace(/`/g, ''));   // `code` is shown as code
    await expect(review.locator('li.is-wrong .why')).toHaveCount(0);
    await expect(review).not.toContainText('Sources');
    await expect(review).not.toContainText('Checked');
    const report = await review.getByRole('link', { name: /Report/ }).getAttribute('href');
    expect(report).toContain('github.com/paullarionov/claude-certified-architect/issues/new?template=wrong-answer.yml');
    expect(report).toContain('question=' + id);
  });

  test('exam mode: 60 questions in 120 minutes, then an overall score with no domain sections', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccar-f-practical');
    const full = examForm(page).locator('label.check', { hasText: 'full length' });
    await expect(full).toContainText('All 60 questions, full length');
    await expect(full).toContainText('120 min');
    await expect(examForm(page)).toContainText('Questions are drawn at random from the set.');
    await full.locator('input').check();
    await examForm(page).locator('button[type=submit]').click();
    await expect(page.locator('.session-name')).toContainText('CCAR-F Practical test');
    await expect(page.locator('.q-head h1')).toHaveText('Question 1 of 60');

    // One right answer, nine wrong, fifty left open.
    for (let i = 0; i < 10; i++) {
      const { answer } = await shown(page);
      const letter = i === 0 ? answer : ['A', 'B', 'C', 'D'].find(l => l !== answer);
      await page.locator('label.opt', { has: page.locator(`#opt-${letter}`) }).click();
      await page.locator('#primary').click();
    }
    await page.locator('#end').click();
    await page.locator('#dialog .btn.primary').click();
    await expect(page.locator('.score')).toHaveText('2% correct');   // 1 of 60
    await expect(page).toHaveTitle(/CCAR-F Practical test/);
    await expect(page.locator('h2', { hasText: 'By domain' })).toHaveCount(0);
    await expect(page.locator('.domain-list')).toHaveCount(0);
    await expect(page.locator('.missed')).toHaveCount(59);
    await expect(page.locator('canvas[role=img]')).toHaveAttribute('aria-label', /CCAR-F Practical test, 2% correct/);

    // Readiness on the set page is one overall figure, with no domains to rank or drill.
    await page.goto('/practice/#/ccar-f-practical');
    const ready = page.locator('.readiness');
    await expect(ready.locator('.ready-score')).toHaveText('10%');
    await expect(ready).toContainText('From your last answer to each of the 10 questions you have tried, out of 60.');
    await expect(ready.locator('.domain-list')).toHaveCount(0);
    await expect(ready.getByRole('button', { name: /Drill/ })).toHaveCount(0);
  });

  test('the results offer the CCAR-F Premium questions, and the set itself has none', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccar-f-practical');
    await expect(page.locator('h1')).toContainText('Practical test');
    await expect(page.locator('p.notice')).toHaveCount(0);   // no "what Premium adds to this exam" notice
    expect(await page.evaluate(() => practical.questions.every(q => q.id.startsWith('ccar-f-pt-')))).toBe(true);
    await examForm(page).locator('input[value="10"]').check();
    await examForm(page).locator('button[type=submit]').click();
    await page.locator('#end').click();
    await page.locator('#dialog .btn.primary').click();
    await expect(page.locator('section.premium.offer')).toContainText('Premium adds 100 harder ones');
  });

  test('progress is kept by question id, so it carries over to another language', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccar-f-practical');
    await practiceForm(page).locator('button[type=submit]').click();
    const { id, answer } = await shown(page);
    const wrong = ['A', 'B', 'C', 'D'].find(letter => letter !== answer);
    await page.locator('label.opt', { has: page.locator(`#opt-${wrong}`) }).click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'Save for review' }).click();
    expect(await page.evaluate(() => Object.keys(saved.history))).toEqual([id]);

    await page.goto('/practice/?lang=ru');
    await expect(page.locator('.practical-row .due')).toHaveText('1 вопрос к повторению');
    await page.goto('/practice/?lang=ru#/ccar-f-practical');
    await page.locator('input[name=set][value=saved]').check();
    await practiceForm(page).locator('button[type=submit]').click();
    expect((await shown(page)).id).toBe(id);
    await expect(page.locator('.q-head .muted')).toHaveText(byId(ru, id).topic);
  });

  test('a language whose copy orders the options differently keeps a right answer right', async ({ page }) => {
    // In Brazilian Portuguese question 30 has its right option under another letter.
    const id = 'ccar-f-pt-30';
    expect(byId(en, id).answer).not.toBe(byId(ptbr, id).answer);
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccar-f-practical');
    await page.evaluate(id => begin(practical, 'practice', [questionsById.get(id)]), id);
    await page.locator('label.opt', { has: page.locator(`#opt-${byId(en, id).answer}`) }).click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.locator('.verdict')).toHaveClass(/good/);

    await page.locator('#lang-select').selectOption('pt-br');
    await expect(page.locator('.q-head .muted')).toHaveText(byId(ptbr, id).topic);
    await expect(page.locator('.verdict')).toHaveClass(/good/);
    expect(await page.evaluate(() => saved.session.items[0].pick)).toBe(byId(ptbr, id).answer);
    expect(await page.evaluate(id => saved.history[id].ok, id)).toBe(true);
  });
});
