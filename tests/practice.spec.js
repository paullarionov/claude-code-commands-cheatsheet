const { test, expect } = require('@playwright/test');
const {
  FREE, API, CHECKOUT, CODES, GOOD,
  bank, serveFree, mockNetwork, withoutPremium, withPremium, storeLicense,
} = require('./helpers/practice-mocks');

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

    await expect(page.locator('.premium-strip').getByRole('link', { name: 'Get Premium for $29' })).toHaveAttribute('href', /^https:\/\/checkout\.dodopayments\.com\//);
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

  test('Back from a #premium link leaves the trainer instead of landing on the offer again', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/about.html');
    await page.goto('/practice/#premium');
    await expect(page.locator('#premium-title')).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/about\.html$/);
  });

  test('exam page: what Premium adds, a locked full-length exam, and the key button', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    await expect(page.locator('.notice', { hasText: 'Premium adds 100 harder questions to this exam' }))
      .toContainText('The real exam has 70 questions in 120 minutes; the free set has 50.');
    const notice = page.locator('.notice.premium-pitch');
    await expect(notice.getByRole('link', { name: 'Get Premium for $29' })).toHaveClass(/btn primary/);
    await expect(notice).toContainText('no account, the license key comes by email · 10-day money-back guarantee');
    const locked = page.locator('label.check.locked');
    await expect(locked).toContainText('70 questions, full length, with Premium ($29)');
    await expect(locked.locator('input')).toBeDisabled();
    await expect(locked.getByRole('link', { name: 'with Premium ($29)' })).toHaveAttribute('href', /^https:\/\/checkout\.dodopayments\.com\//);
    await page.getByRole('button', { name: 'I have a license key' }).click();
    await expect(page.locator('#license-key')).toBeFocused();
    await page.goBack();   // the key form opened on the practice home; Back returns to the exam
    await expect(page).toHaveURL(/#\/ccao-f$/);
    await expect(page.locator('.notice.premium-pitch')).toBeVisible();
  });

  test('exam page: one Premium question to try for free, then an offer about it', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    await page.getByRole('button', { name: 'Try a Premium question' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Question 1 of 1');
    await expect(page.locator('.q-head .tag')).toHaveText('Premium');
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'See results' }).click();
    const offer = page.locator('.premium.offer');
    await expect(offer.getByRole('heading')).toHaveText('That was a Premium question');
    await expect(offer).toContainText('Premium adds 100 new, harder CCAO-F questions like it');
    // Tried once: the exam page stops offering it, and the free set and readiness ignore it.
    await page.goto('/practice/#/ccao-f');
    await expect(page.getByRole('button', { name: 'Try a Premium question' })).toHaveCount(0);
    await expect(page.locator('.lede')).toContainText('50 practice questions');
  });

  const sampleResults = async page => {
    await page.goto('/practice/#/ccao-f');
    await page.getByRole('button', { name: 'Try a Premium question' }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'See results' }).click();
  };

  test('results: who pays for the exam, asked once; "My employer" leads to the team request', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await sampleResults(page);
    const group = page.getByRole('group', { name: 'Who pays for your exam?' });
    await expect(group.getByRole('button')).toHaveText(['I do', 'My employer', 'Not decided yet']);
    await group.getByRole('button', { name: 'My employer' }).click();
    await expect(page.locator('#payer-thanks')).toBeFocused();
    await expect(page.locator('#payer-thanks')).toContainText('Thanks, this helps us decide what to build next.');
    expect(await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.endsWith('payer'))[1])).toBe('"employer"');
    await page.locator('#payer-thanks').getByRole('button', { name: 'Ask for a team price' }).click();
    await expect(page.locator('#team-details')).toHaveAttribute('open', '');
    await expect(page.locator('#team-email')).toBeFocused();
    // Answered once: after a reload the results page does not ask again.
    await page.goto('/practice/#/ccao-f/results');
    await page.reload();
    await expect(page.locator('h1.score')).toBeVisible();
    await expect(page.locator('.payer')).toHaveCount(0);
  });

  test('results: an answer given in another tab stops the question here too', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await sampleResults(page);
    await expect(page.locator('.payer')).toHaveCount(1);
    await page.evaluate(() => {
      localStorage.setItem('claude-cert-practice:payer', '"self"');
      window.dispatchEvent(new StorageEvent('storage', { key: 'claude-cert-practice:payer' }));
    });
    await expect(page.locator('.payer')).toHaveCount(0);
  });

  test('exam page: an optional exam date shows the days left and the pace for the free set', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    const date = new Date(Date.now() + 14 * 864e5);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    await page.getByLabel('Your exam date (optional)').fill(iso);
    await expect(page.locator('#exam-date-status')).toHaveText('14 days to go. About 4 questions a day covers every free question you have not tried yet.');
    await page.reload();
    await expect(page.getByLabel('Your exam date (optional)')).toHaveValue(iso);
    await expect(page.locator('#exam-date-status')).toContainText('14 days to go.');
  });

  test('exam page: with Premium the pace still counts the free questions it names', async ({ page }) => {
    await withPremium(page);
    await storeLicense(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    const date = new Date(Date.now() + 10 * 864e5);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    await page.getByLabel('Your exam date (optional)').fill(iso);
    await expect(page.locator('#exam-date-status')).toHaveText('10 days to go. About 5 questions a day covers every free question you have not tried yet.');
  });

  test('exam page: an exam date that has passed is dropped', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) localStorage.setItem('claude-cert-practice:dates', JSON.stringify({ 'CCAO-F': '2020-01-01' }));
      sessionStorage.setItem('seeded', '1');
    });
    await page.goto('/practice/#/ccao-f');
    await expect(page.getByLabel('Your exam date (optional)')).toHaveValue('');
    await expect(page.locator('#exam-date-status')).toHaveText('');
  });

  test('exam page: a key refused while the banks load still gets the Premium question to try', async ({ page }) => {
    await withPremium(page);
    await storeLicense(page);
    await mockNetwork(page, { bankStatus: 403 });
    await page.goto('/practice/#/ccao-f');
    await expect(page.locator('.notice.premium-pitch')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try a Premium question' })).toBeVisible();
  });

  test('exam page: the updates form is there too, and says where it was used', async ({ page }) => {
    await withPremium(page);
    const seen = await mockNetwork(page);
    await page.goto('/practice/#/ccao-f');
    await page.getByLabel('Your email').fill('a@b.c');
    await page.getByRole('button', { name: 'Subscribe' }).click();
    await expect(page.locator('#updates-status')).toContainText('confirm your address');
    expect(seen.some(r => r.path === '/v1/subscribe')).toBe(true);
  });

  test('the header follows a dark system theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await withoutPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/');
    const colors = await page.locator('nav.navbar').evaluate(nav => [getComputedStyle(nav).backgroundColor, getComputedStyle(nav.querySelector('.logo')).color]);
    expect(colors).toEqual(['rgb(17, 19, 25)', 'rgb(231, 233, 239)']);
  });

  test('results: early on, one quiet line instead of an offer', async ({ page }) => {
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
    await expect(page.locator('.premium.offer')).toHaveCount(0);
    await expect(page.locator('.offer-quiet')).toHaveText('47 free CCAO-F questions still to try. What Premium adds');
    await page.locator('.offer-quiet').getByRole('button', { name: 'What Premium adds' }).click();
    await expect(page.locator('#premium-title')).toBeFocused();
  });

  // A finished session straight from storage: which free questions were answered before, and what this one held.
  const ids = list => list.map(n => `ccao-f-${String(n).padStart(3, '0')}`);
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  async function finished(page, { history, items, mode = 'practice', dates }) {
    await page.addInitScript(([history, items, mode, dates]) => {
      localStorage.setItem('claude-cert-practice:history', JSON.stringify(Object.fromEntries(history.map(id => [id, { ok: true, at: Date.now(), streak: 1 }]))));
      localStorage.setItem('claude-cert-practice:result', JSON.stringify({ exam: 'CCAO-F', mode, at: Date.now(), timedOut: false, items: items.map(id => ({ id, pick: 'A' })) }));
      if (dates) localStorage.setItem('claude-cert-practice:dates', JSON.stringify(dates));
    }, [history, items, mode, dates || null]);
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccao-f/results');
  }
  const offerCases = [
    { name: 'a free domain used up', history: ids(range(1, 49).filter(n => n % 2)), items: ids([1]),
      title: 'You have seen every free question in Domain one', body: 'Retrying them now tests memory more than understanding. Premium adds 100 new, harder CCAO-F questions in every domain' },
    { name: 'most of the free set tried', history: ids(range(1, 31)), items: ids([2]),
      title: '19 free CCAO-F questions left', body: 'Premium adds 100 new, harder CCAO-F questions, plus full-length mock exams' },
    { name: 'the longest free exam', history: ids(range(1, 50)), items: ids(range(1, 50)), mode: 'exam',
      title: 'Rehearse the full CCAO-F exam', body: 'The real exam is 70 questions in 120 minutes.' },
    { name: 'every free question tried', history: ids(range(1, 50)), items: ids([7]),
      title: 'You have tried every free CCAO-F question', body: 'plus full-length mock exams' },
  ];
  for (const c of offerCases) {
    test(`results: the offer after ${c.name}`, async ({ page }) => {
      await finished(page, c);
      const offer = page.locator('.premium.offer');
      await expect(offer.getByRole('heading')).toHaveText(c.title);
      await expect(offer).toContainText(c.body);
      await expect(offer.getByRole('link', { name: 'Get Premium for $29' })).toHaveClass(/btn primary/);
      await expect(offer).toContainText('10-day money-back guarantee');
    });
  }

  test('results: with an exam date, the offer says how many days are left', async ({ page }) => {
    const date = new Date(Date.now() + 10 * 864e5);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    await finished(page, { history: ids(range(1, 31)), items: ids([2]), dates: { 'CCAO-F': iso } });
    await expect(page.locator('.premium.offer p').first()).toContainText('Your exam is in 10 days. Premium adds 100 new');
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
  test('home: the Premium plan leads to the offer, every exam links to its practice test', async ({ page }) => {
    await page.goto('/');
    const premium = page.locator('#premium a[href="/practice/#premium"]');
    await expect(premium).toHaveText(/Get Premium for \$29/);
    await expect(page.locator('#premium a[href="/refund.html"]')).toBeVisible();
    for (const code of CODES) await expect(page.locator(`a[href="/practice/#/${code}"]`)).toHaveCount(1);
  });

  test('social proof: real numbers and a quote anyone can check', async ({ page }) => {
    await page.goto('/');
    const pill = page.locator('.hero a.pill');
    await expect(pill).toHaveAttribute('href', 'https://github.com/paullarionov/claude-certified-architect');
    await expect(pill).toContainText(/[\d,]+ stars on GitHub/);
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
    // PostHog goes through the site's own /ingest proxy; routes added later win over the one above.
    await page.route('https://claude-guides.com/ingest/**', route => route.fulfill({ json: {} }));
    await page.route('https://claude-guides.com/ingest/static/**', route => route.fulfill({ contentType: 'text/javascript', body: 'window.__phLoaded = true;' }));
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
    expect(config.api_host).toBe('/ingest');
    expect(config.ui_host).toBe('https://us.posthog.com');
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
    const seen = await calls(page);
    expect(seen).toContainEqual(['capture', 'checkout_clicked', { placement: 'offer' }, { transport: 'sendBeacon' }]);
    // Each offer on the page counts one view, however often the page redraws.
    const views = seen.filter(call => call[1] === 'premium_offer_viewed').map(call => call[2].placement).sort();
    expect(views).toEqual(['offer', 'strip']);
  });

  test('a team request open is counted once per real open and names where it came from', async ({ page, baseURL }) => {
    await asLiveSite(page, baseURL);
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/#/ccao-f');
    await page.getByRole('button', { name: 'Try a Premium question' }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'See results' }).click();
    await page.locator('.premium.offer').getByRole('button', { name: 'Buying for a team?' }).click();
    const team = page.locator('#team-details');
    await expect(team).toHaveAttribute('open', '');
    await page.waitForTimeout(1500);   // the page redraws every second: a rebuilt open form must not count again
    const summary = team.locator('summary');
    await summary.click();   // closed: not an open
    await expect(team).not.toHaveAttribute('open', '');
    await summary.click();   // opened again from the panel itself
    await expect(team).toHaveAttribute('open', '');
    await page.locator('#team-email').fill('lead@acme.io');
    await page.getByLabel('Team size').selectOption('21-50');
    await page.getByRole('button', { name: 'Ask for a team price' }).click();
    await expect(page.locator('#team-status')).toContainText('lead@acme.io');
    const seen = await calls(page);
    expect(seen.filter(call => call[1] === 'team_request_opened').map(call => call[2])).toEqual([{ from: 'results' }, { from: 'offer' }]);
    expect(seen.filter(call => call[1] === 'team_request_sent').map(call => call[2])).toEqual([{ ok: true, size: '21-50', from: 'offer' }]);
  });

  test('the who-pays answer is recorded with the exam and whether the reader bought, nothing else', async ({ page, baseURL }) => {
    await asLiveSite(page, baseURL);
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/#/ccao-f');
    await page.getByRole('button', { name: 'Try a Premium question' }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'See results' }).click();
    await page.getByRole('button', { name: 'Not decided yet' }).click();
    await expect(page.locator('#payer-thanks')).toBeVisible();
    await expect(page.locator('#payer-thanks button')).toHaveCount(0);   // no team link unless an employer pays
    const seen = await calls(page);
    expect(seen.filter(call => call[1] === 'payer_answered').map(call => call[2])).toEqual([{ payer: 'undecided', exam: 'ccao-f', licensed: false }]);
  });

  test('landing on #premium counts each offer once, like any other view of the home page', async ({ page, baseURL }) => {
    await asLiveSite(page, baseURL);
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/#premium');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('#buy')).toBeVisible();
    const views = async () => (await calls(page)).filter(call => call[1] === 'premium_offer_viewed').map(call => call[2].placement).sort();
    await expect.poll(views).toEqual(['offer', 'strip']);
  });

  test('sessions name the set and the interface language, not its text', async ({ page, baseURL }) => {
    await asLiveSite(page, baseURL);
    await withoutPremium(page);
    await mockNetwork(page);
    await page.goto('https://claude-guides.com/practice/?lang=ru#/ccar-f');
    await expect.poll(() => page.evaluate(() => window.__phLoaded)).toBe(true);
    await page.locator('form:has(input[name=size]) input[value="10"]').check();
    await page.locator('form:has(input[name=size]) button[type=submit]').click();
    await page.locator('#end').click();
    await page.locator('#dialog .btn.primary').click();
    await expect(page.locator('.score')).toBeVisible();
    const seen = await calls(page);
    expect(seen.find(call => call[1] === 'session_started')[2]).toEqual({ exam: 'ccar-f', mode: 'exam', questions: 10, premium: false, lang: 'ru' });
    expect(seen.find(call => call[1] === 'session_finished')[2]).toEqual({ exam: 'ccar-f', mode: 'exam', answered: 10, percent: 0, timed_out: false, premium: false, lang: 'ru' });
  });

  test('local copies of the site send nothing', async ({ page }) => {
    const posthog = [];
    page.on('request', request => /posthog\.com|\/ingest\//.test(request.url()) && posthog.push(request.url()));
    await mockNetwork(page);
    await withPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(5);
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
    await expect(page.locator('.lede')).toContainText('Every answer links to the official source');   // not in the fake: English
    await expect(page.locator('#export')).toHaveText('Сохранить прогресс в файл');
    await expect(page.locator('#lang-select')).toHaveValue('ru');
    await expect(page.locator('.navbar .logo')).toHaveAttribute('href', '/ru/');
    await expect(page.locator('.navbar a[data-i18n="nav-exams"]')).toHaveAttribute('href', '/exams/');   // the exam pages are English only
    await expect(page.locator('main a[href*="practical"]')).toHaveCount(0);   // the retired practical test is not offered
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

  test('on a right-to-left page the English questions keep left-to-right text', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/?lang=ar#/ccar-f');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.locator('form:has(input[name=set]) button[type=submit]').click();
    for (const selector of ['.scenario', '#answers legend', 'label.opt span:last-child']) {
      await expect(page.locator(selector).first()).toHaveAttribute('dir', 'ltr');
    }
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
    await expect(page.locator('.exam-row')).toHaveCount(5);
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

test.describe('the retired CCAR-F practical test', () => {
  test('an old link opens the free CCAR-F bank, in any language, and asks for no practical bank', async ({ page }) => {
    const asked = [];
    page.on('request', request => /practical/.test(request.url()) && asked.push(request.url()));
    await mockNetwork(page);
    await withoutPremium(page);
    for (const [address, lang] of [['/practice/#/ccar-f-practical', 'en'], ['/practice/?lang=ru#/ccar-f-practical', 'ru'],
      ['/practice/?lang=ar#/CCAR-F-PRACTICAL/session', 'ar'], ['/practice/?lang=de#ccar-f-practical/results', 'de']]) {
      await page.goto(address);
      await expect(page).toHaveURL(/\/practice\/#\/ccar-f$/);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('h1')).toContainText('CCAR-F');
      await expect(page.locator('form:has(input[name=size])')).toBeVisible();   // the exam page, not the trainer home
    }
    expect(asked).toEqual([]);
  });

  test('the redirect rewrites the address in place, so Back skips the old link', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(5);
    const before = await page.evaluate(() => history.length);
    await page.evaluate(() => { location.hash = '#/ccar-f-practical'; });
    await expect(page).toHaveURL(/#\/ccar-f$/);
    await expect(page.locator('h1')).toContainText('CCAR-F');
    expect(await page.evaluate(() => history.length)).toBe(before + 1);   // one entry, for the bank it landed on
    await page.goBack();
    await expect(page).toHaveURL(/\/practice\/$/);
    await expect(page.locator('.exam-row')).toHaveCount(5);
  });

  test('a saved session of the practical test is dropped, not resumed', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('claude-cert-practice:session', JSON.stringify({
      exam: 'CCAR-F-PRACTICAL', mode: 'practice', pos: 0, items: [{ id: 'ccar-f-pt-01', pick: null }],
    })));
    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/#/ccar-f-practical/session');
    await expect(page).toHaveURL(/#\/ccar-f$/);
    await expect(page.locator('form:has(input[name=size])')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
  });
});

test.describe('practice page translations', () => {
  // A practice session on fixed questions, so the test knows which ones have a translation in the fixture.
  const seedSession = (page, exam, ids) => page.addInitScript(([exam, ids]) => {
    localStorage.setItem('claude-cert-practice:session', JSON.stringify({ exam, mode: 'practice', pos: 0, items: ids.map(id => ({ id, pick: null })) }));
  }, [exam, ids]);
  const toggle = page => page.locator('#translate');

  test('a free CCAR-F question switches to Russian and back, with lang set and a note', async ({ page }) => {
    const errors = [];
    page.on('console', msg => msg.type() === 'error' && errors.push(msg.text()));
    const asked = [];
    page.on('request', request => /\/translations\//.test(request.url()) && asked.push(request.url()));
    await mockNetwork(page);
    await withoutPremium(page);
    await seedSession(page, 'CCAR-F', ['ccar-f-001', 'ccar-f-002']);
    await page.goto('/practice/?lang=ru#/ccar-f/session');

    await expect(toggle(page)).toHaveText('Показать перевод: Русский');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.scenario')).toHaveText('Scenario for ccar-f-001.');
    expect(asked).toEqual([]);   // nothing is fetched until the reader asks for it
    const box = await toggle(page).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);

    await toggle(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.scenario')).toHaveText('Сценарий для ccar-f-001.');
    await expect(page.locator('.scenario')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('.options legend')).toHaveText('Вопрос ccar-f-001?');
    await expect(page.locator('.options legend')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('label.opt').first()).toContainText('A.');
    await expect(page.locator('label.opt').first()).toContainText('Верно');
    await expect(page.locator('.translate-note')).toHaveText('Машинный перевод, носитель языка его ещё не проверял. Сам экзамен проходит на английском.');
    await expect(toggle(page)).toHaveText('Показать оригинал');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle(page)).toBeFocused();
    expect(asked).toEqual(['https://paullarionov.github.io/claude-certified-architect/exams/ccar-f/translations/questions.ru.json']);

    // The choice is kept: a reload shows the translation again.
    await page.reload();
    await expect(page.locator('.scenario')).toHaveText('Сценарий для ccar-f-001.');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');

    await toggle(page).click();
    await expect(page.locator('.scenario')).toHaveText('Scenario for ccar-f-001.');
    await expect(page.locator('.scenario')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.options legend')).toHaveText('Question ccar-f-001?');
    await expect(page.locator('.translate-note')).toHaveCount(0);
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('claude-cert-practice:translate'))).toBe('false');
    expect(errors).toEqual([]);
  });

  test('explanations are translated after answering; scoring and sources stay; a question without a translation has no toggle', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.addInitScript(() => localStorage.setItem('claude-cert-practice:translate', 'true'));
    await seedSession(page, 'CCAR-F', ['ccar-f-002', 'ccar-f-040']);
    await page.goto('/practice/?lang=ru#/ccar-f/session');
    await expect(page.locator('.options legend')).toHaveText('Вопрос ccar-f-002?');

    await page.locator('label.opt').first().click();
    await page.locator('#primary').click();
    await expect(page.locator('.verdict.good')).toBeVisible();
    await expect(page.locator('.question')).toHaveText('Вопрос ccar-f-002?');
    await expect(page.locator('.review .why').first()).toHaveText('Потому что.');
    await expect(page.locator('.review .why').first()).toHaveAttribute('lang', 'ru');
    await expect(page.locator('.review-opts li.is-correct')).toContainText('Верно');
    await expect(page.locator('.refs a[href*="platform.claude.com"]')).toHaveCount(1);
    await expect(page.locator('.translate-note')).toBeVisible();

    await page.locator('#primary').click();
    await expect(page.locator('.scenario')).toHaveText('Scenario for ccar-f-040.');   // not in the file: English, no toggle
    await expect(toggle(page)).toHaveCount(0);
    await expect(page.locator('.translate-note')).toHaveCount(0);
  });

  test('no toggle for other exams, other languages or Premium questions', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await seedSession(page, 'CCDV-F', ['ccdv-f-001']);
    await page.goto('/practice/?lang=ru#/ccdv-f/session');
    await expect(page.locator('.scenario')).toHaveText('Scenario for ccdv-f-001.');
    await expect(toggle(page)).toHaveCount(0);

    for (const code of ['en', 'de', 'zh-tw']) {
      const other = await page.context().newPage();
      await mockNetwork(other);
      await withoutPremium(other);
      await seedSession(other, 'CCAR-F', ['ccar-f-001']);
      await other.goto(`/practice/?lang=${code}#/ccar-f/session`);
      await expect(other.locator('.scenario')).toHaveText('Scenario for ccar-f-001.');
      await expect(other.locator('#translate')).toHaveCount(0);
      await other.close();
    }

    const paid = await page.context().newPage();
    await withPremium(paid);
    await storeLicense(paid);
    await mockNetwork(paid);
    await seedSession(paid, 'CCAR-F', ['ccar-f-101']);
    await paid.goto('/practice/?lang=ru#/ccar-f/session');
    await expect(paid.locator('.scenario')).toHaveText('Scenario for ccar-f-101.');
    await expect(paid.locator('.tag')).toBeVisible();
    await expect(paid.locator('#translate')).toHaveCount(0);
    await paid.close();
  });

  test('a translation that does not load hides the toggle and keeps the English text', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.route('**/ccar-f/translations/**', route => route.fulfill({ status: 500, body: '', headers: { 'access-control-allow-origin': '*' } }));
    await seedSession(page, 'CCAR-F', ['ccar-f-001']);
    await page.goto('/practice/?lang=ru#/ccar-f/session');
    await toggle(page).click();
    await expect(toggle(page)).toHaveCount(0);
    await expect(page.locator('.scenario')).toHaveText('Scenario for ccar-f-001.');
    await expect(page.locator('.translate-note')).toHaveCount(0);
    await expect(page.locator('label.opt')).toHaveCount(4);
  });
});
