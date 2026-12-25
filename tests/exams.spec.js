const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { ROOT, read } = require('./helpers');
const { mockNetwork, withoutPremium } = require('./helpers/practice-mocks');

// The exam pages at fixed addresses, /exams/ and /exams/<code>/, built by scripts/build-exams.mjs from i18n/exams.json.
const data = JSON.parse(read('i18n/exams.json'));
const SITE = 'https://claude-guides.com';

test('the exam pages are up to date with i18n/exams.json', () => {
  execFileSync('node', [path.join(ROOT, 'scripts/build-exams.mjs'), '--check'], { cwd: ROOT, stdio: 'pipe' });
});

test.describe('exam pages', () => {
  for (const exam of data.exams) {
    const url = `/exams/${exam.slug}/`;

    test(`${url}: heading, canonical, practise button, domains and breadcrumbs`, async ({ page }) => {
      const response = await page.goto(url);
      expect(response.status()).toBe(200);
      await expect(page.locator('h1')).toHaveText(`${exam.code}: ${exam.name} exam`);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}${url}`);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE}${url}`);
      const practise = page.getByRole('link', { name: `Practise ${exam.code} questions` });
      await expect(practise).toHaveAttribute('href', `/practice/#/${exam.slug}`);
      await expect(practise).toHaveClass(/primary/);
      await expect(page.getByRole('link', { name: 'Official exam guide (PDF)' })).toHaveAttribute('href', exam.guide);

      // Every domain with its weight and its count of free questions.
      const rows = page.locator('table:has(th:text-is("Weight")) tbody tr');
      await expect(rows).toHaveCount(exam.domains.length);
      for (const [i, d] of exam.domains.entries()) {
        await expect(rows.nth(i)).toHaveText(`${i + 1}${d.name}${d.weight}%${d.questions}`);
      }

      const lds = (await page.locator('script[type="application/ld+json"]').allTextContents()).map(text => JSON.parse(text));
      expect(lds.map(x => x['@type']).sort()).toEqual(['BreadcrumbList', 'Course', 'FAQPage']);
      const ld = lds.find(x => x['@type'] === 'BreadcrumbList');
      expect(ld.itemListElement.map(item => item.item)).toEqual([`${SITE}/`, `${SITE}/exams/`, `${SITE}${url}`]);
      // FAQPage data is allowed only for questions the page shows: each one is a heading under "Frequently asked questions".
      const faq = lds.find(x => x['@type'] === 'FAQPage').mainEntity;
      const shown = page.locator('h2:text-is("Frequently asked questions") ~ h3');
      await expect(shown).toHaveText(faq.map(q => q.name));
      for (const q of faq) await expect(page.locator(`h3:text-is("${q.name}") + p`)).toHaveText(q.acceptedAnswer.text);
      expect(lds.find(x => x['@type'] === 'Course').offers.price).toBe('0');

      const text = await page.locator('body').innerText();
      expect(text).not.toContain('·');
      await expect(page.getByRole('heading', { name: 'What changed in exam guide 1.2' })).toHaveCount(exam.changes ? 1 : 0);
      await expect(page.getByRole('link', { name: 'Read the study guide on GitHub' })).toHaveCount(exam.studyGuide ? 1 : 0);
      await expect(page.locator('.weeks > li')).toHaveCount(4);
    });

    test(`${url}: "Quiz me with Claude" opens claude.ai with the exam's domains`, async ({ page }) => {
      await page.goto(url);
      const quiz = page.getByRole('link', { name: 'Quiz me with Claude' });
      const href = await quiz.getAttribute('href');
      expect(href.startsWith('https://claude.ai/new?q=')).toBe(true);
      const prompt = decodeURIComponent(href.slice('https://claude.ai/new?q='.length));
      expect(prompt).toContain(exam.code);
      expect(prompt).toContain('one question at a time');
      for (const [i, d] of exam.domains.entries()) expect(prompt).toContain(`${i + 1}. ${d.name} (${d.weight}%)`);
      await expect(page.locator('details pre')).toHaveText(prompt);   // the prompt shown is the prompt sent
    });

    test(`${url}: no horizontal scrolling at 360px`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.goto(url, { waitUntil: 'networkidle' });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    });
  }

  test('/exams/ lists the five exams and links each page', async ({ page }) => {
    await page.goto('/exams/');
    await expect(page.locator('h1')).toHaveText('Claude certification exams');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}/exams/`);
    const cards = page.locator('.cards > li');
    await expect(cards).toHaveCount(5);
    for (const [i, exam] of data.exams.entries()) {
      await expect(cards.nth(i).locator('h2 a')).toHaveAttribute('href', `/exams/${exam.slug}/`);
      await expect(cards.nth(i)).toContainText(exam.format.Fee.replace(' USD', ''));
    }
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test('the home page links every exam name to its page', () => {
    for (const exam of data.exams) expect(read('index.html')).toContain(`<a class="xw__name" href="/exams/${exam.slug}/"`);
  });

  test('the sitemap lists the exam pages', () => {
    const sitemap = read('sitemap.xml');
    for (const p of ['/exams/', ...data.exams.map(e => `/exams/${e.slug}/`)]) expect(sitemap).toContain(`<loc>${SITE}${p}</loc>`);
  });
});

test.describe('retake plan', () => {
  test('every exam page has one score field per domain, labelled with its name and weight', async ({ page }) => {
    for (const exam of data.exams) {
      await page.goto(`/exams/${exam.slug}/`);
      const fields = page.locator('#retake-form input[type="number"]');
      await expect(fields).toHaveCount(exam.domains.length);
      for (const [i, d] of exam.domains.entries()) {
        await expect(page.getByLabel(`${d.name} (${d.weight}% of the exam)`, { exact: true })).toHaveAttribute('data-weight', String(d.weight));
      }
      // The plan comes right after the preparation plan.
      const h2s = await page.locator('h2').allTextContents();
      expect(h2s[h2s.indexOf('Preparation plan') + 1]).toBe('Retake plan');
      await expect(page.locator('#retake-result')).toHaveAttribute('aria-live', 'polite');
    }
  });

  // CCAR-F weights 27, 18, 20, 20, 15. Points lost: 8.1, 9, 4, 12, 6.
  const scores = [70, 50, 80, 40, 60];
  const order = [3, 1, 0, 4, 2];

  test('CCAR-F: the plan lists the domains by points lost, with trainer links for the first ones', async ({ page }) => {
    const exam = data.exams.find(e => e.slug === 'ccar-f');
    const requests = [];
    await page.goto('/exams/ccar-f/', { waitUntil: 'networkidle' });
    page.on('request', r => requests.push(r.url()));
    for (const [i, s] of scores.entries()) await page.locator(`#retake-${i + 1}`).fill(String(s));
    await page.locator('#retake-5').press('Enter');   // the keyboard submits the form

    const items = page.locator('#retake-result ol.plan > li');
    await expect(items).toHaveCount(5);
    for (const [k, i] of order.entries()) await expect(items.nth(k).locator('strong')).toHaveText(exam.domains[i].name);
    await expect(items.nth(0)).toContainText('Your score 40%, weight 20% of the exam');
    await expect(items.nth(0)).toContainText("Start here: about 12% of the exam's points were lost in this domain.");
    await expect(items.nth(1)).toContainText("Then this one: about 9%");
    await expect(items.nth(2)).toContainText("Review later: about 8%");
    // Week 1 holds the top two domains, and only they link the trainer.
    await expect(items.locator('a')).toHaveCount(2);
    await expect(items.nth(0).locator('a')).toHaveAttribute('href', '/practice/#/ccar-f');
    await expect(page.locator('#retake-result .schedule > li').first()).toHaveText(new RegExp(`^Week 1: ${exam.domains[3].name} and ${exam.domains[1].name}\\.`));
    await expect(page.locator('#retake-result a[href="/blog/claude-certification-retake-renewal-passing-score.html"]')).toHaveCount(1);
    expect(requests, 'the plan is built in the page').toEqual([]);
    expect(await page.locator('#retake-result').innerText()).not.toContain('·');
  });

  test('CCAR-F: an out-of-range or empty score shows an error under its field and no plan', async ({ page }) => {
    await page.goto('/exams/ccar-f/');
    for (const [i, s] of scores.entries()) await page.locator(`#retake-${i + 1}`).fill(String(s));
    await page.locator('#retake-2').fill('150');
    await page.locator('#retake-4').fill('');
    await page.getByRole('button', { name: 'Build my plan' }).click();

    await expect(page.locator('#retake-2')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#retake-2')).toHaveAccessibleDescription('Enter a number from 0 to 100.');
    await expect(page.locator('#retake-4')).toHaveAccessibleDescription(/from 0 to 100/);
    await expect(page.locator('#retake-2')).toBeFocused();   // the first bad field
    await expect(page.locator('#retake-1')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#retake-1-error')).toBeHidden();
    await expect(page.locator('#retake-result')).toBeEmpty();

    // Fixing the value clears its error; the plan builds once every field is fine.
    await page.locator('#retake-2').fill('50');
    await expect(page.locator('#retake-2-error')).toBeEmpty();
    await page.locator('#retake-4').fill('40');
    await page.getByRole('button', { name: 'Build my plan' }).click();
    await expect(page.locator('#retake-result ol.plan > li')).toHaveCount(5);
  });

  test('CCAR-F: the filled plan does not scroll horizontally at 320px and keeps 44px targets', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto('/exams/ccar-f/', { waitUntil: 'networkidle' });
    for (const [i, s] of scores.entries()) await page.locator(`#retake-${i + 1}`).fill(String(s));
    await page.getByRole('button', { name: 'Build my plan' }).click();
    await expect(page.locator('#retake-result ol.plan > li')).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    for (const target of [page.locator('#retake-1'), page.getByRole('button', { name: 'Build my plan' })]) {
      expect((await target.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('trainer and the exam pages', () => {
  test('without scripts the trainer shows a static heading and links to every exam', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/practice/');
    await expect(page.locator('h1')).toHaveText('Free practice questions for the five Claude certification exams');
    for (const exam of data.exams) {
      await expect(page.locator(`a[href="/practice/#/${exam.slug}"]`)).toHaveCount(1);
      await expect(page.locator(`a[href="/exams/${exam.slug}/"]`)).toHaveText('About the exam');
    }
    await context.close();
  });

  test('with scripts the static list is hidden before the app runs, and the app rows link the exam pages', async ({ page }) => {
    // The page without the app's script: only the marker in <head> has run, and it alone must hide the static list.
    await page.route('**/practice/', async route => {
      const html = (await (await route.fetch()).text());
      return route.fulfill({ contentType: 'text/html', body: html.slice(0, html.indexOf('<script type="application/json" id="i18n-en">')) + '</body></html>' });
    });
    await page.goto('/practice/');
    await expect(page.locator('.static-home')).toHaveCount(1);
    await expect(page.locator('.static-home')).toBeHidden();
    await page.unroute('**/practice/');

    await mockNetwork(page);
    await withoutPremium(page);
    await page.goto('/practice/');
    await expect(page.locator('.exam-row')).toHaveCount(5);
    await expect(page.locator('.static-home')).toHaveCount(0);
    await expect(page.locator('h1')).toHaveCount(1);
    const about = page.locator('.exam-row .about a');
    await expect(about).toHaveCount(5);
    await expect(about.nth(3)).toHaveAttribute('href', '/exams/ccar-f/');
    // The row-wide link still opens the trainer's exam page.
    await page.locator('.exam-row h2 a').first().click();
    await expect(page).toHaveURL(/#\/ccao-f$/);
  });

  test('a shared result points to the exam page, and the trainer button stays', async ({ page }) => {
    await mockNetwork(page);
    await withoutPremium(page);
    await page.addInitScript(() => {
      window.__copied = [];
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: text => { window.__copied.push(text); return Promise.resolve(); } } });
    });
    await page.goto('/practice/#/ccar-f');
    await page.getByRole('button', { name: /Start practice/ }).click();
    await page.locator('label.opt').first().click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await page.getByRole('button', { name: 'Finish' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Finish' }).click();
    await expect(page).toHaveURL(/#\/ccar-f\/results$/);
    await page.getByRole('button', { name: 'Copy result as text' }).click();
    const copied = await page.evaluate(() => window.__copied[0]);
    expect(copied.trim().split('\n').pop()).toBe(new URL('/exams/ccar-f/', page.url()).href);
    await expect(page.getByRole('link', { name: 'Start another session' })).toHaveAttribute('href', '#/ccar-f');
  });
});

test.describe('trainer layout stability', () => {
  // The footer used to jump down when the banks arrived (CLS 0.26 to 0.37). Fonts are blocked so only layout counts.
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    for (const hash of ['', '#/ccar-f']) {
      test(`no layout shift while /practice/${hash} loads at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await withoutPremium(page);
        await mockNetwork(page);
        await page.route('https://paullarionov.github.io/**', async route => {
          await new Promise(resolve => setTimeout(resolve, 300));
          return route.fallback();
        });
        await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort());
        await page.addInitScript(() => {
          window.__cls = 0;
          new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; })
            .observe({ type: 'layout-shift', buffered: true });
        });
        await page.goto(`/practice/${hash}`);
        await expect(page.locator(hash ? 'form:has(input[name=size])' : '.exam-row').first()).toBeVisible();
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => window.__cls)).toBeLessThan(0.01);
      });
    }
  }
});

// One page per CCAR-F task statement at /exams/ccar-f/topics/<id>/, built by scripts/build-exams.mjs from i18n/ccar-f-topics.json.
test.describe('CCAR-F task statement pages', () => {
  const topics = JSON.parse(read('i18n/ccar-f-topics.json'));
  const exam = data.exams.find(e => e.slug === topics.exam);
  const urlOf = t => `/exams/${topics.exam}/topics/${t.id.replace('.', '-')}/`;

  test('there is a page for each of the 30 task statements, and every free question appears on one of them', () => {
    expect(topics.tasks.map(t => t.id)).toEqual([1, 2, 3, 4, 5].flatMap(d => Array.from({ length: [7, 5, 6, 6, 6][d - 1] }, (_, i) => `${d}.${i + 1}`)));
    const ids = topics.tasks.flatMap(t => t.questions);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(exam.domains.reduce((n, d) => n + d.questions, 0));
  });

  for (const [i, t] of topics.tasks.entries()) {
    const url = urlOf(t);
    test(`${url}: heading, canonical, breadcrumbs, questions behind "Show answer" and prev/next`, async ({ page }) => {
      const response = await page.goto(url);
      expect(response.status()).toBe(200);
      await expect(page.locator('h1')).toHaveText(`CCAR-F task ${t.id}: ${t.title}`);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}${url}`);
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE}${url}`);
      const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
      expect(ld['@type']).toBe('BreadcrumbList');
      expect(ld.itemListElement.map(item => [item.name, item.item])).toEqual([
        ['Certification', `${SITE}/`], ['Exams', `${SITE}/exams/`], ['CCAR-F', `${SITE}/exams/ccar-f/`], [`Task ${t.id}`, `${SITE}${url}`],
      ]);

      // Each question with its four options; the answer is closed until the reader opens it.
      expect(t.questions.length).toBeGreaterThanOrEqual(1);
      await expect(page.locator('section.q')).toHaveCount(t.questions.length);
      await expect(page.locator('section.q .opts > li')).toHaveCount(t.questions.length * 4);
      await expect(page.locator('section.q details')).toHaveCount(t.questions.length);
      await expect(page.locator('section.q details summary').first()).toHaveText('Show answer');
      const q = topics.questions[t.questions[0]];
      await expect(page.locator('section.q').first().getByText(`Answer: ${q.answer}.`)).toBeHidden();

      await expect(page.locator('main a[href="/exams/ccar-f/"]').first()).toBeVisible();
      await expect(page.locator('main a[href="/practice/#/ccar-f"]').first()).toBeVisible();
      const prev = topics.tasks[i - 1], next = topics.tasks[i + 1];
      await expect(page.locator('a[rel="prev"]')).toHaveCount(prev ? 1 : 0);
      await expect(page.locator('a[rel="next"]')).toHaveCount(next ? 1 : 0);
      if (prev) await expect(page.locator('a[rel="prev"]')).toHaveAttribute('href', urlOf(prev));
      if (next) await expect(page.locator('a[rel="next"]')).toHaveAttribute('href', urlOf(next));
      expect(await page.locator('body').innerText()).not.toContain('·');
    });
  }

  test('"Show answer" opens the answer, every option\'s explanation and the cited docs', async ({ page }) => {
    const t = topics.tasks[0], q = topics.questions[t.questions[0]];
    await page.goto(urlOf(t));
    const first = page.locator('section.q').first();
    await first.getByText('Show answer').click();
    await expect(first.getByText(`Answer: ${q.answer}.`)).toBeVisible();
    for (const k of Object.keys(q.options).filter(k => k !== q.answer)) await expect(first.getByText(`${k}: ${q.explanations[k]}`)).toBeVisible();
    await expect(first.locator('details a')).toHaveCount(q.sources.length);
    await expect(first.locator('details a').first()).toHaveAttribute('href', q.sources[0].url.replace(/\.md$/, ''));
  });

  test('/exams/ccar-f/ links all 30 task statement pages', async ({ page }) => {
    await page.goto('/exams/ccar-f/');
    const links = page.locator('h2#task-statements ~ ul a[href*="/topics/"]');
    await expect(links).toHaveCount(30);
    for (const [i, t] of topics.tasks.entries()) await expect(links.nth(i)).toHaveAttribute('href', urlOf(t));
  });

  test('the sitemap lists the 30 task statement pages', () => {
    const sitemap = read('sitemap.xml');
    for (const t of topics.tasks) expect(sitemap).toContain(`<loc>${SITE}${urlOf(t)}</loc>`);
  });

  test('a task statement page does not scroll horizontally at 360px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(urlOf(topics.tasks.find(t => t.id === '3.1')), { waitUntil: 'networkidle' });
    await page.locator('section.q details summary').first().click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
