// The deployed site with everything real: GitHub Pages banks, the license worker, Cloudflare, the github.io redirects.
// Run with: npm run test:live   (see playwright.live.config.js)
const { test, expect } = require('@playwright/test');
// Same list as i18n/langs.mjs (an ES module, which this CommonJS spec cannot require).
const LANGS = [
  { code: 'en', hreflang: 'en' }, { code: 'ar', hreflang: 'ar', dir: 'rtl' }, { code: 'de', hreflang: 'de' },
  { code: 'es', hreflang: 'es' }, { code: 'fr', hreflang: 'fr' }, { code: 'he', hreflang: 'he', dir: 'rtl' },
  { code: 'hi', hreflang: 'hi' }, { code: 'it', hreflang: 'it' }, { code: 'ja', hreflang: 'ja' }, { code: 'ko', hreflang: 'ko' },
  { code: 'pt-br', hreflang: 'pt-BR' }, { code: 'ru', hreflang: 'ru' }, { code: 'tr', hreflang: 'tr' }, { code: 'uk', hreflang: 'uk' },
  { code: 'ur', hreflang: 'ur', dir: 'rtl' }, { code: 'vi', hreflang: 'vi' }, { code: 'zh', hreflang: 'zh-Hans' }, { code: 'zh-tw', hreflang: 'zh-Hant' },
];

const SITE = 'https://claude-guides.com';
const PAGES = 'https://paullarionov.github.io/claude-certified-architect';
const PRODUCT = 'pdt_0NuaaizSeUgB44q6Y2zzl';
const EXAMS = { 'ccao-f': 50, 'ccdv-f': 50, 'ccdv-p': 50, 'ccar-f': 60, 'ccar-p': 50 };
const PRACTICAL = ['en', 'es', 'fr', 'ja', 'ko', 'pt-br', 'ru', 'uk', 'zh'];
const homeOf = code => (code === 'en' ? '/' : `/${code}/`);

// Nothing reaches PostHog and nothing reaches the checkout: analytics requests are recorded, then dropped.
async function guard(page) {
  const analytics = [], errors = [], failed = [];
  await page.route('https://us.i.posthog.com/**', route => { analytics.push(route.request()); return route.abort(); });
  await page.route('https://checkout.dodopayments.com/**', route => route.abort());
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/posthog|ERR_FAILED|net::|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.on('response', r => { if (r.url().startsWith(SITE) && r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  return { analytics, errors, failed };
}

test.describe('the live site', () => {
  test('every page in the sitemap answers 200 and has no template markers left', async ({ request }) => {
    const xml = await (await request.get(`${SITE}/sitemap.xml`)).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    expect(urls.length).toBeGreaterThan(50);
    for (const code of LANGS.map(l => l.code)) expect(urls).toContain(SITE + homeOf(code));
    const bad = [];
    for (let i = 0; i < urls.length; i += 12) {
      await Promise.all(urls.slice(i, i + 12).map(async url => {
        const res = await request.get(url);
        const body = res.ok() ? await res.text() : '';
        if (!res.ok()) bad.push(`${res.status()} ${url}`);
        else if (/\{\{@?[a-z][a-z0-9-]*\}\}/.test(body)) bad.push(`template marker on ${url}`);   // ours, not ${{ secrets.X }} in code samples
      }));
    }
    expect(bad).toEqual([]);
  });

  test('the home page in all 18 languages: language, direction, alternates and the way into the trainer @mobile', async ({ page }) => {
    const { errors, failed } = await guard(page);
    for (const lang of LANGS) {
      await page.goto(homeOf(lang.code));
      await expect(page.locator('html')).toHaveAttribute('lang', lang.hreflang);
      await expect(page.locator('html')).toHaveAttribute('dir', lang.dir || 'ltr');
      await expect(page.locator('link[rel=alternate][hreflang]')).toHaveCount(19);
      const practice = lang.code === 'en' ? '/practice/' : `/practice/?lang=${lang.code}`;
      await expect(page.locator('.hero .btn.primary')).toHaveAttribute('href', practice);
      await expect(page.locator('.formats a').nth(1)).toHaveAttribute('href', `${practice}#/ccar-f-practical`);
      await expect(page.locator('.lang-switch a[aria-current="page"]')).toHaveAttribute('href', homeOf(lang.code));
    }
    expect(errors).toEqual([]);
    expect(failed).toEqual([]);
  });

  test('newcomer: home → trainer → CCAR-F practice on the real questions → results with the Premium offer', async ({ page }) => {
    const { errors, failed } = await guard(page);
    await test.step('home leads into the trainer', async () => {
      await page.goto('/');
      await page.locator('.hero .btn.primary').click();
      await expect(page).toHaveURL(/\/practice\/(#\/)?$/);
    });
    await test.step('the real banks, the practical test and the real Premium catalog', async () => {
      const rows = page.locator('.exam-row');
      await expect(rows).toHaveCount(6);
      for (const [code, n] of Object.entries(EXAMS)) {
        await expect(page.locator('.exam-row', { hasText: code.toUpperCase() }).first()).toContainText(`${n} practice questions`);
      }
      await expect(page.locator('.practical-row')).toContainText('60 questions');
      await expect(page.locator('.premium-strip')).toContainText('$29');
      await expect(page.locator('#buy')).toHaveAttribute('href',
        `https://checkout.dodopayments.com/buy/${PRODUCT}?redirect_url=${encodeURIComponent(`${SITE}/practice/`)}`);
    });
    await test.step('practice three questions and see why', async () => {
      await page.goto('/practice/#/ccar-f');
      await page.getByRole('button', { name: /Start practice/ }).click();
      for (let i = 0; i < 3; i++) {
        await page.locator('label.opt').first().click();
        await page.getByRole('button', { name: 'Check answer' }).click();
        await expect(page.locator('.verdict')).toBeVisible();
        await expect(page.locator('.review .why').first()).toBeVisible();
        await page.getByRole('button', { name: 'Next question' }).click();
      }
    });
    await test.step('finish: a score and an offer of harder questions', async () => {
      await page.getByRole('button', { name: 'Finish' }).click();
      await page.locator('dialog').getByRole('button', { name: 'Finish' }).click();
      await expect(page.locator('.score')).toBeVisible();
      const offer = page.locator('.premium.offer');
      await expect(offer).toContainText('You have tried 3 of the 60 free CCAR-F questions');
      await expect(offer.getByRole('link', { name: 'Get Premium for $29' })).toHaveAttribute('href', new RegExp(`/buy/${PRODUCT}\\?`));
    });
    expect(errors).toEqual([]);
    expect(failed).toEqual([]);
  });

  test('Russian visitor: /ru/ → trainer in Russian → the practical test in Russian from GitHub Pages @mobile', async ({ page }) => {
    const { errors, failed } = await guard(page);
    await page.goto('/ru/');
    await expect(page.locator('h1')).toContainText('Сдайте');
    await page.locator('.hero .btn.primary').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('.practical-row')).toContainText('60 вопросов');
    await page.locator('.practical-row a').first().click();
    await expect(page.locator('h1')).toHaveText('CCAR-F Практический тест');
    await page.locator('form button[type=submit]').first().click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Проверить ответ' }).click();
    const why = page.locator('.review li.is-correct .why');
    await expect(why).toBeVisible();
    expect(await why.innerText()).toMatch(/[а-яё]{4,}/i);
    await expect(page.locator('.navbar .logo')).toHaveAttribute('href', '/ru/');
    expect(errors).toEqual([]);
    expect(failed).toEqual([]);
  });

  test('a wrong license key is refused by the real license server and Premium stays locked', async ({ page }) => {
    const { errors } = await guard(page);
    await page.goto('/practice/');
    await page.getByText('I already have a license key').click();
    await page.getByLabel('License key from your purchase email').fill('LIVE-TEST-NOT-A-REAL-KEY-0000');
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await expect(page.locator('#premium-status')).toContainText(/not found|does not look like a license key/);
    await expect(page.locator('#buy')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('claude-cert-practice:license'))).toBeNull();
    expect(errors).toEqual([]);
  });

  test('analytics: PostHog loads cookieless, and the trainer reports the funnel without personal data', async ({ page, context }) => {
    // PostHog itself drops events from automated browsers ("user agent looks like a bot"), so nothing from these runs is
    // recorded. What the site controls is checked here: the configuration, and what the trainer hands to posthog.capture.
    await guard(page);
    await page.goto('/practice/#/ccar-f');
    await page.waitForFunction(() => window.posthog && window.posthog.__loaded);
    const config = await page.evaluate(() => {
      const c = window.posthog.config;
      window.__captured = [];
      const capture = window.posthog.capture.bind(window.posthog);
      window.posthog.capture = (event, props, options) => { window.__captured.push({ event, props }); return capture(event, props, options); };
      return { cookieless: c.cookieless_mode, profiles: c.person_profiles, recording: c.disable_session_recording, surveys: c.disable_surveys };
    });
    expect(config).toEqual({ cookieless: 'always', profiles: 'identified_only', recording: true, surveys: true });
    await page.getByRole('button', { name: /Start practice/ }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Finish' }).click();
    const captured = await page.evaluate(() => window.__captured);
    const started = captured.find(c => c.event === 'session_started'), finished = captured.find(c => c.event === 'session_finished');
    expect(started.props).toMatchObject({ exam: 'ccar-f', mode: 'practice' });
    expect(finished.props).toMatchObject({ exam: 'ccar-f', answered: 1 });
    expect(JSON.stringify(captured)).not.toMatch(/license_key|@[a-z0-9-]+\.[a-z]{2,}|scenario|explanation/i);
    expect(await context.cookies()).toEqual([]);
  });

  test('the old github.io practical tests and practice page redirect into the trainer, in their language', async ({ page }) => {
    await guard(page);
    for (const lang of PRACTICAL) {
      await page.goto(`${PAGES}/practical_test_${lang}.html`);
      await page.waitForURL(`${SITE}/practice/#/ccar-f-practical`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.locator('h1')).toContainText('CCAR-F');
      await expect(page.locator('.notice.error, .error-box')).toHaveCount(0);
    }
    await page.goto(`${PAGES}/practice/`);
    await page.waitForURL(new RegExp(`^${SITE}/practice/`));
  });

  test('the practical test banks on GitHub Pages: 60 questions in each language, the same questions by id', async ({ request }) => {
    let ids = null;
    for (const lang of PRACTICAL) {
      const res = await request.get(`${PAGES}/exams/ccar-f/practical/questions.${lang}.json`);
      expect(res.status(), lang).toBe(200);
      const bank = await res.json();
      expect(bank.lang).toBe(lang);
      expect(bank.questions, lang).toHaveLength(60);
      for (const q of bank.questions) expect(Object.keys(q.options), `${lang} ${q.id}`).toContain(q.answer);
      const these = bank.questions.map(q => q.id);
      if (ids) expect(these, lang).toEqual(ids); else ids = these;
    }
  });

  test('the GitHub README sends readers to the site, and every site link in it works', async ({ request }) => {
    const readme = await (await request.get('https://raw.githubusercontent.com/paullarionov/claude-certified-architect/main/README.md')).text();
    const links = [...new Set([...readme.matchAll(/https:\/\/claude-guides\.com[^)\s"]*/g)].map(m => m[0].split('#')[0]))];
    expect(links.length).toBeGreaterThan(20);
    for (const code of LANGS.map(l => l.code)) expect(links).toContain(SITE + homeOf(code));
    const bad = [];
    await Promise.all(links.map(async url => { const res = await request.get(url); if (!res.ok()) bad.push(`${res.status()} ${url}`); }));
    expect(bad).toEqual([]);
  });

  test('pages that link into the trainer: blog guide, blog post, footer, legal pages', async ({ page }) => {
    const { errors, failed } = await guard(page);
    await page.goto('/blog/best-practices.html');
    await page.locator('nav.navbar a[href^="/practice/"]').click();
    await expect(page).toHaveURL(/\/practice\//);
    await page.goto('/blog/claude-certified-architect-practice-questions.html');
    await expect(page.locator('details.answer').first()).not.toHaveAttribute('open', '');
    await expect(page.locator('a[href="/practice/#/ccar-f"]').first()).toBeVisible();
    for (const legal of ['/privacy.html', '/terms.html', '/refund.html']) {
      const res = await page.goto(legal);
      expect(res.status(), legal).toBe(200);
      await expect(page.locator('h1')).toBeVisible();
    }
    expect(errors).toEqual([]);
    expect(failed).toEqual([]);
  });
});

test.describe('the live site offline', () => {
  test.use({ serviceWorkers: 'allow' });
  test('after one visit the trainer and a question bank load without a network', async ({ page, context }) => {
    await guard(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row').first()).toBeVisible();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();   // the worker now controls the page and caches what it loads
    await expect(page.locator('.exam-row').first()).toBeVisible();
    await page.goto('/practice/#/ccar-f');
    await expect(page.getByRole('button', { name: /Start practice/ })).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.exam-row, h1').first()).toBeVisible();
    await page.goto('/practice/#/ccar-f');
    await expect(page.getByRole('button', { name: /Start practice/ })).toBeVisible();
    await context.setOffline(false);
  });
});
