const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs');
const { CHECKOUT, mockNetwork, withPremium, withoutPremium, FREE, API } = require('./helpers/practice-mocks');

// Whole visitor journeys across pages, clicking what a person sees. Only other hosts are mocked:
// the free banks on github.io, the license worker, PostHog and Dodo checkout (never opened).
// Each stage is a test.step, so a failure names where the visitor got stuck.

const ru = require('../practice/i18n/ru.json');
const ar = require('../practice/i18n/ar.json');
const home = { ru: require('../i18n/home/ru.json'), ar: require('../i18n/home/ar.json') };

/** Console errors, page errors and failed same-origin requests along the way; `allow` lists the expected ones. */
function watch(page, baseURL, allow = []) {
  const problems = [];
  const allowed = text => allow.some(re => re.test(text));
  page.on('console', msg => msg.type() === 'error' && !allowed(msg.text()) && problems.push(`console: ${msg.text()}`));
  page.on('pageerror', error => problems.push(`page error: ${error.message}`));
  page.on('response', res => res.url().startsWith(baseURL) && res.status() >= 400 && !allowed(res.url()) && problems.push(`${res.status()} ${res.url()}`));
  // A navigation cancels the requests of the page it leaves; that is not a failure.
  page.on('requestfailed', req => req.url().startsWith(baseURL) && req.failure().errorText !== 'net::ERR_ABORTED'
    && !allowed(req.url()) && problems.push(`failed: ${req.url()} ${req.failure().errorText}`));
  return problems;
}

/** Everything a journey needs before its first page: mocks, Premium on or off, and the watcher. */
async function visitor(page, baseURL, { premium = true, allow } = {}) {
  await page.route(/posthog\.com/, route => route.abort());
  const seen = await mockNetwork(page);
  await (premium ? withPremium(page) : withoutPremium(page));
  return { seen, problems: watch(page, baseURL, allow) };
}

test.describe('journeys', () => {
  test('an English newcomer finds the trainer, practises, retries the misses and sees the offer', async ({ page, baseURL }) => {
    const { problems } = await visitor(page, baseURL);

    await test.step('home page: the hero leads to the trainer', async () => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toContainText('practice tests');
      await page.locator('.hero').getByRole('link', { name: 'Start practicing' }).click();
      await expect(page).toHaveURL(/\/practice\/$/);
    });

    await test.step('trainer home: five exams', async () => {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Practice questions for the Claude certification exams');
      await expect(page.locator('.exam-row')).toHaveCount(5);
      await page.getByRole('link', { name: /^CCAR-F Exam/ }).click();
      await expect(page).toHaveURL(/#\/ccar-f$/);
    });

    await test.step('practice: one right, one wrong, one by keyboard', async () => {
      await page.getByRole('button', { name: /^Start practice/ }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Question 1 of 50');

      await page.getByText('Right', { exact: true }).click();   // the generated banks keep the right answer under A
      await page.getByRole('button', { name: 'Check answer' }).click();
      await expect(page.locator('.verdict')).toContainText('Correct');
      await page.getByRole('button', { name: 'Next question' }).click();

      await page.getByText('Wrong one', { exact: true }).click();
      await page.getByRole('button', { name: 'Check answer' }).click();
      await expect(page.locator('.verdict')).toContainText('Incorrect');
      // The explanation sits under each option, the sources and the check date under the options.
      await expect(page.locator('li.is-correct .why')).toHaveText('Because.');
      await expect(page.locator('li.is-wrong .why')).toHaveText('No.');
      await expect(page.getByText('Sources', { exact: true })).toBeVisible();
      await expect(page.getByRole('link', { name: /Intro/ })).toHaveAttribute('href', /platform\.claude\.com\/docs\/en\/intro/);
      await page.getByRole('button', { name: 'Next question' }).click();

      await page.keyboard.press('1');
      await page.keyboard.press('Enter');   // checks
      await expect(page.locator('.verdict')).toContainText('Correct');
      await page.keyboard.press('Enter');   // next
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Question 4 of 50');
    });

    await test.step('finish: score and the missed question', async () => {
      await page.getByRole('button', { name: 'Finish' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
      await expect(page).toHaveURL(/#\/ccar-f\/results$/);
      await expect(page.locator('.score')).toHaveText('67% correct');
      await expect(page.getByRole('heading', { name: 'Missed questions (1)' })).toBeVisible();
      await expect(page.locator('article.missed')).toHaveCount(1);
    });

    await test.step('retry missed: only the missed question comes back', async () => {
      const missed = await page.locator('article.missed .refs .code').textContent();
      await page.getByRole('button', { name: 'Retry missed questions (1)' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Question 1 of 1');
      await page.getByText('Right', { exact: true }).click();
      await page.getByRole('button', { name: 'Check answer' }).click();
      await expect(page.locator('.refs .code')).toHaveText(missed);
      await page.getByRole('button', { name: 'See results' }).click();
      await expect(page.locator('.score')).toHaveText('100% correct');
      await expect(page.getByText('None. Every question in this session was answered correctly.')).toBeVisible();
    });

    await test.step('results: one quiet line leads to the offer, whose buy link goes to checkout and comes back here', async () => {
      await expect(page.locator('.premium.offer')).toHaveCount(0);   // 47 free questions are still untried
      await page.locator('.offer-quiet').getByRole('button', { name: 'What Premium adds' }).click();
      const buy = page.locator('#buy');
      await expect(buy).toHaveAttribute('href', `${CHECKOUT}?redirect_url=${encodeURIComponent(`${baseURL}/practice/`)}`);
    });

    expect(problems).toEqual([]);
  });

  test('a buyer comes back from checkout, uses the full-length exam, and removes Premium again', async ({ page, baseURL }) => {
    const { problems } = await visitor(page, baseURL, { allow: [/status of 404/] });   // the worker's "not found" for a wrong key

    await test.step('before buying: the full-length exam is locked', async () => {
      await page.goto('/practice/#/ccao-f');
      await expect(page.locator('label.check.locked')).toContainText('70 questions, full length, with Premium');
    });

    await test.step('a failed payment says so and unlocks nothing', async () => {
      await page.goto('/practice/?payment_id=pay_2&status=failed');
      await expect(page.locator('#premium-status')).toContainText('The payment was not completed');
      await expect(page).not.toHaveURL(/status=/);
    });

    await test.step('a wrong key through "I have a key" is refused', async () => {
      await page.getByRole('button', { name: 'Have a license key? Unlock Premium' }).click();
      await page.getByLabel('License key from your purchase email').fill('KEY-TYPO');
      await page.getByRole('button', { name: 'Unlock', exact: true }).click();
      await expect(page.locator('#premium-status')).toContainText('That license key was not found');
      await expect(page.locator('.exam-row').first()).toContainText('50 practice questions');
    });

    await test.step('back from checkout with the key: thanks, Premium active', async () => {
      await page.goto('/practice/?payment_id=pay_1&status=succeeded&license_key=KEY-GOOD');
      await expect(page.locator('#premium-status')).toContainText('Premium is unlocked on this device. Thank you!');
      await expect(page).not.toHaveURL(/license_key/);
      await expect(page.locator('.exam-row').first()).toContainText('150 practice questions (100 Premium)');
    });

    await test.step('exam page: the full-length mock is open', async () => {
      await page.getByRole('link', { name: /^CCAO-F/ }).click();
      const full = page.getByRole('radio', { name: /70 questions, full length/ });
      await expect(full).toBeEnabled();
      await full.check();
      await page.getByRole('button', { name: 'Start exam' }).click();
    });

    await test.step('exam mode: a timer, one answer, submit', async () => {
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Question 1 of 70');
      await expect(page.getByRole('timer')).toContainText(/2:00:00|1:59:5\d/);
      await page.getByText('Right', { exact: true }).click();
      await page.getByRole('button', { name: 'Submit', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText('You answered 1 of 70 questions.');
      await page.getByRole('dialog').getByRole('button', { name: 'Submit exam' }).click();
      await expect(page.locator('.score')).toHaveText('1% correct');
      await expect(page.locator('.premium.offer')).toHaveCount(0);   // nothing to sell to a buyer
    });

    await test.step('remove Premium from this device: back to free, with the offer', async () => {
      await page.goto('/practice/');
      await page.getByRole('button', { name: 'Remove from this device' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
      await expect(page.getByText('Premium was removed from this device.')).toBeVisible();
      await expect(page.locator('#buy')).toBeVisible();
      await expect(page.locator('.exam-row').first()).toContainText('50 practice questions');
    });

    expect(problems).toEqual([]);
  });

  test('a returning learner keeps progress, reviews what is due, and moves it to another browser', async ({ page, baseURL, browser }) => {
    const { problems } = await visitor(page, baseURL, { premium: false });

    await test.step('first visit: three answers, two of them wrong', async () => {
      await page.goto('/practice/#/ccao-f');
      await page.getByRole('button', { name: /^Start practice/ }).click();
      for (const pick of ['Wrong one', 'Right', 'Wrong two']) {
        await page.getByText(pick, { exact: true }).click();
        await page.getByRole('button', { name: 'Check answer' }).click();
        await page.getByRole('button', { name: 'Next question' }).click();
      }
      await page.getByRole('button', { name: 'Finish' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Finish' }).click();
      await expect(page.locator('.score')).toHaveText('33% correct');
    });

    await test.step('reload: the progress and the due count are on the home page', async () => {
      await page.goto('/practice/');
      await page.reload();
      const due = page.locator('.exam-row').first().getByRole('link', { name: '2 questions due for review' });
      await expect(due).toBeVisible();
      await due.click();
      await expect(page.locator('.readiness')).toContainText('Answer at least 10 questions to see a readiness figure. So far: 3.');
    });

    await test.step('review session: only the two due questions', async () => {
      await page.getByRole('button', { name: 'Review 2 due questions' }).click();
      for (let i = 1; i <= 2; i++) {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Question ${i} of 2`);
        await page.getByText('Right', { exact: true }).click();
        await page.getByRole('button', { name: 'Check answer' }).click();
        await page.getByRole('button', { name: i === 2 ? 'See results' : 'Next question' }).click();
      }
      await expect(page.locator('.score')).toHaveText('100% correct');
      await page.goto('/practice/');
      await expect(page.locator('.exam-row').first().locator('.due')).toHaveCount(0);
    });

    let file;
    await test.step('save progress to a file', async () => {
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save progress to a file' }).click()]);
      file = await download.path();
      expect(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')).history)).toHaveLength(3);
    });

    await test.step('another browser loads the file and shows the same progress', async () => {
      const context = await browser.newContext({ serviceWorkers: 'block' });
      const other = await context.newPage();
      const more = await visitor(other, baseURL, { premium: false });
      await other.goto('/practice/#/ccao-f');
      await expect(other.locator('.readiness')).toHaveCount(0);   // nothing answered here yet
      const [chooser] = await Promise.all([other.waitForEvent('filechooser'), other.getByRole('button', { name: 'Load progress from a file' }).click()]);
      await chooser.setFiles(file);
      await expect(other.getByRole('dialog')).toContainText('Progress loaded');
      await other.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
      await expect(other.locator('.readiness')).toContainText('So far: 3.');
      expect(more.problems).toEqual([]);
      await context.close();
    });

    expect(problems).toEqual([]);
  });

  test('a reader comes from the blog and finds the legal pages', async ({ page, baseURL }) => {
    const { problems } = await visitor(page, baseURL, { premium: false });

    await test.step('blog guide: the navbar leads to the trainer', async () => {
      await page.goto('/blog/best-practices.html');
      await page.locator('nav.navbar').getByRole('link', { name: 'Practice' }).click();
      await expect(page).toHaveURL(/\/practice\/$/);
      await expect(page.locator('.exam-row')).toHaveCount(5);
    });

    await test.step('blog post: answers stay hidden until asked for', async () => {
      await page.goto('/blog/claude-certified-architect-practice-questions.html');
      const answers = page.locator('details.answer');
      await expect(answers).toHaveCount(10);
      const first = answers.first();
      await expect(first).not.toHaveAttribute('open', '');
      await expect(first.locator(':scope > :not(summary)').first()).toBeHidden();
      await first.getByText('Show the answer').click();
      await expect(first.locator(':scope > :not(summary)').first()).toBeVisible();
    });

    await test.step('blog post: the call to action opens the CCAR-F test', async () => {
      await page.getByRole('link', { name: 'Start the free CCAR-F practice test →' }).click();
      await expect(page).toHaveURL(/\/practice\/#\/ccar-f$/);
      await expect(page.getByRole('button', { name: /^Start practice/ })).toBeVisible();
    });

    await test.step('site footer: "Practice tests" leads to the trainer', async () => {
      await page.goto('/blog/claude-certified-architect-practice-questions.html');
      await page.locator('.site-footer').getByRole('link', { name: 'Practice tests' }).click();
      await expect(page).toHaveURL(/\/practice\/$/);
    });

    for (const [name, path] of [['Terms', '/terms.html'], ['Privacy', '/privacy.html'], ['Refund policy', '/refund.html']]) {
      await test.step(`trainer footer: ${name}`, async () => {
        await page.goto('/practice/');
        await page.locator('footer').getByRole('link', { name, exact: true }).click();
        await expect(page).toHaveURL(new RegExp(`${path.replace('.', '\\.')}$`));
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      });
    }

    expect(problems).toEqual([]);
  });

  test('things going wrong: banks down, the license server down, a dictionary missing', async ({ page, baseURL }) => {
    // The failures below are the point of this test: the browser reports them, the page must cope.
    const { problems } = await visitor(page, baseURL, { allow: [/status of (404|500|503)/, /\/practice\/i18n\/de\.json$/] });

    await test.step('free banks answer 500: the visitor is told, not shown a blank page', async () => {
      // Layered over the mocks and switched off afterwards (unroute would drop the mocks too and reach the real host).
      let down = true;
      await page.route(`${FREE}/**`, route => (down ? route.fulfill({ status: 500, body: 'Server error' }) : route.fallback()));
      await page.goto('/practice/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('The question banks could not be loaded');
      await expect(page.getByText('Check your connection and reload the page.')).toBeVisible();
      down = false;
    });

    await test.step('the license server is down: the free trainer still works', async () => {
      await page.route(`${API}/**`, route => route.fulfill({ status: 503, body: 'Unavailable', headers: { 'access-control-allow-origin': '*' } }));
      await page.goto('/practice/');
      await expect(page.locator('.exam-row')).toHaveCount(5);
      await page.getByRole('link', { name: /^CCAO-F/ }).click();
      await page.getByRole('button', { name: /^Start practice/ }).click();
      await page.getByText('Right', { exact: true }).click();
      await page.getByRole('button', { name: 'Check answer' }).click();
      await expect(page.locator('.verdict')).toContainText('Correct');
      // Home again: the offer falls back to its wording without counts, and no error reaches the screen.
      await page.goto('/practice/');
      await expect(page.locator('.premium-strip')).toContainText('Hundreds of harder questions');
      await expect(page.locator('main')).not.toContainText(/could not|did not answer|error/i);
    });

    await test.step('a dictionary that is not there: English, silently', async () => {
      await page.route('**/practice/i18n/de.json', route => route.fulfill({ status: 404, body: 'Not found' }));
      await page.goto('/practice/?lang=de');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Practice questions for the Claude certification exams');
      await expect(page.locator('main')).not.toContainText(/error|could not/i);
    });

    expect(problems).toEqual([]);
  });
});

test.describe('journeys: a Russian visitor', () => {
  test.use({ locale: 'ru-RU' });

  test('follows the language suggestion and practises CCAR-F in Russian', async ({ page, baseURL }) => {
    const { problems } = await visitor(page, baseURL, { premium: false });

    await test.step('English home page suggests Russian', async () => {
      await page.goto('/');
      const bar = page.locator('.lang-suggest');
      await expect(bar).toContainText('Эта страница есть на русском.');
      await bar.getByRole('link', { name: 'Открыть' }).click();
      await expect(page).toHaveURL(/\/ru\/$/);
      await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    });

    await test.step('Russian home page: the hero leads to the trainer in Russian', async () => {
      await page.locator('.hero').getByRole('link', { name: home.ru['cta-start'] }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru['home-title']);
      await expect(page).toHaveURL(/\/practice\/$/);   // ?lang=ru has done its job and left the address
      expect(await page.evaluate(() => localStorage.getItem('claude-guides:lang'))).toBe('ru');
    });

    await test.step('the exam rows are in Russian; the questions are in English, and the page says so', async () => {
      await expect(page.locator('main')).toContainText(ru['home-questions-english']);
      const row = page.locator('.exam-row', { hasText: 'CCAR-F' });
      await expect(row).toContainText('50 тренировочных вопросов');
      await row.locator('h2 a').click();
      await expect(page).toHaveURL(/#\/ccar-f$/);
      await page.getByRole('button', { name: 'Начать тренировку (50 вопросов)' }).click();
    });

    await test.step('a wrong answer: the Russian verdict, the English explanation under the right option', async () => {
      await page.getByText('Wrong one', { exact: true }).click();   // the generated banks keep the right answer under A
      await page.getByRole('button', { name: ru['session-check'] }).click();
      await expect(page.locator('.q-head .muted')).toHaveText(/^Domain (one|two)$/);
      await expect(page.locator('li.is-correct .why')).toHaveText('Because.');
      await expect(page.locator('li.is-correct .why')).toHaveAttribute('lang', 'en');
      await expect(page.locator('li.is-correct .mark')).toContainText(ru['review-correct']);
    });

    await test.step('finish: the results are in Russian', async () => {
      await page.getByRole('button', { name: ru['session-finish'] }).click();
      await page.getByRole('dialog').getByRole('button', { name: ru['dialog-finish-ok'] }).click();
      await expect(page.locator('.score')).toHaveText('Верно: 0%');
      await expect(page).toHaveTitle(/CCAR-F/);
    });

    await test.step('the navbar leads back to the Russian home page', async () => {
      await page.locator('nav.navbar .logo').click();   // the logo leads to the home page in the trainer's language
      await expect(page).toHaveURL(/\/ru\/$/);
    });

    await test.step('the trainer without ?lang stays Russian', async () => {
      await page.goto('/practice/');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(ru['home-title']);
      await expect(page.locator('#lang-select')).toHaveValue('ru');
    });

    expect(problems).toEqual([]);
  });
});

test.describe('journeys: an Arabic visitor on a phone', () => {
  const { defaultBrowserType, ...iphone } = devices['iPhone 13'];   // CI has Chromium only
  test.use(iphone);

  test('reads right to left, takes a short CCAR-F exam in English, then switches to English', async ({ page, baseURL }) => {
    const { problems } = await visitor(page, baseURL, { premium: false });

    await test.step('Arabic home page is right to left', async () => {
      await page.goto('/ar/');
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await page.locator('.hero').getByRole('link', { name: home.ar['cta-start'] }).click();
      await expect(page).toHaveURL(/\/practice\/$/);
    });

    await test.step('trainer in Arabic, right to left', async () => {
      await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar['home-title']);
      await expect(page.locator('main')).toContainText(ar['home-questions-english']);
      await page.locator('.exam-row', { hasText: 'CCAR-F' }).locator('h2 a').click();
      await expect(page).toHaveURL(/#\/ccar-f$/);
    });

    await test.step('a 10-question exam: English questions keep left-to-right text', async () => {
      await page.locator('form:has(input[name=size])').getByRole('radio').first().check();
      await page.getByRole('button', { name: ar['exam-start'] }).click();
      await expect(page.locator('.scenario')).toHaveAttribute('dir', 'ltr');
      await expect(page.locator('.scenario')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('timer')).toBeVisible();
      await page.locator('label.opt').first().click();
      await page.getByRole('button', { name: ar['session-submit'], exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: ar['dialog-submit-ok'] }).click();
      await expect(page.locator('.score')).toHaveText(/^(0|10)% إجابات صحيحة$/);
    });

    await test.step('the language picker switches to English and left to right', async () => {
      await page.locator('#lang-select').selectOption('en');
      await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
      await expect(page.locator('.score')).toHaveText(/^(0|10)% correct$/);
      await page.locator('nav.navbar .logo').click();   // the logo leads to the home page in the trainer's language
      await expect(page).toHaveURL(new RegExp(`^${baseURL}/$`));
    });

    expect(problems).toEqual([]);
  });
});
