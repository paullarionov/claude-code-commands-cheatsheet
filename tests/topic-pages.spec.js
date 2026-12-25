const { test, expect } = require('@playwright/test');
const { read } = require('./helpers');

// Task statement pages of the other four exams, /exams/<code>/topics/<id>/, built by scripts/build-exams.mjs from
// i18n/<code>-topics.json. CCAR-F has its own, stricter block in exams.spec.js.
const SITE = 'https://claude-guides.com';
const data = JSON.parse(read('i18n/exams.json'));

for (const slug of ['ccao-f', 'ccdv-f', 'ccdv-p', 'ccar-p']) {
  const topics = JSON.parse(read(`i18n/${slug}-topics.json`));
  const exam = data.exams.find(e => e.slug === slug);
  const urlOf = t => `/exams/${slug}/topics/${t.id.replace('.', '-')}/`;
  const n = topics.tasks.length;

  test.describe(`${exam.code} task statement pages`, () => {
    test(`tasks are numbered per domain, every domain has some, and every free question is on a page`, () => {
      expect(topics.exam).toBe(slug);
      const byDomain = new Map();
      for (const t of topics.tasks) {
        const [d, k] = t.id.split('.').map(Number);
        byDomain.set(d, [...(byDomain.get(d) || []), k]);
        expect(t.questions.length, `task ${t.id} has a question`).toBeGreaterThanOrEqual(1);
        for (const id of t.questions) expect(topics.questions[id], `${id} on task ${t.id}`).toBeTruthy();
      }
      expect([...byDomain.keys()]).toEqual(exam.domains.map((_, i) => i + 1));
      for (const ks of byDomain.values()) expect(ks).toEqual(ks.map((_, i) => i + 1));
      expect(new Set(topics.tasks.flatMap(t => t.questions)).size).toBe(exam.domains.reduce((s, d) => s + d.questions, 0));
    });

    test(`/exams/${slug}/ links all ${n} task statement pages in order`, async ({ page }) => {
      await page.goto(`/exams/${slug}/`);
      const links = page.locator('h2#task-statements ~ ul a[href*="/topics/"]');
      await expect(links).toHaveCount(n);
      for (const [i, t] of topics.tasks.entries()) await expect(links.nth(i)).toHaveAttribute('href', urlOf(t));
    });

    test(`the sitemap lists the ${n} pages`, () => {
      const sitemap = read('sitemap.xml');
      for (const t of topics.tasks) expect(sitemap).toContain(`<loc>${SITE}${urlOf(t)}</loc>`);
    });

    for (const [i, t] of topics.tasks.entries()) {
      const url = urlOf(t);
      test(`${url}: heading, canonical, breadcrumbs, questions and prev/next`, async ({ page }) => {
        const response = await page.goto(url);
        expect(response.status()).toBe(200);
        await expect(page.locator('h1')).toHaveText(`${exam.code} task ${t.id}: ${t.title}`);
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}${url}`);
        await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${SITE}/img/og/${slug}.png`);
        const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
        expect(ld.itemListElement.map(item => [item.name, item.item])).toEqual([
          ['Certification', `${SITE}/`], ['Exams', `${SITE}/exams/`], [exam.code, `${SITE}/exams/${slug}/`], [`Task ${t.id}`, `${SITE}${url}`],
        ]);
        await expect(page.locator('.lede')).toContainText(`version ${topics.version}`);

        await expect(page.locator('section.q')).toHaveCount(t.questions.length);
        await expect(page.locator('section.q details')).toHaveCount(t.questions.length);
        const q = topics.questions[t.questions[0]];
        await expect(page.locator('section.q').first().getByText(`Answer: ${q.answer}.`)).toBeHidden();

        await expect(page.locator(`main a[href="/practice/#/${slug}"]`).first()).toBeVisible();
        await expect(page.getByRole('link', { name: '10-minute domain check' })).toHaveAttribute('href', `/practice/#/${slug}/check`);
        const prev = topics.tasks[i - 1], next = topics.tasks[i + 1];
        await expect(page.locator('a[rel="prev"]')).toHaveCount(prev ? 1 : 0);
        await expect(page.locator('a[rel="next"]')).toHaveCount(next ? 1 : 0);
        if (prev) await expect(page.locator('a[rel="prev"]')).toHaveAttribute('href', urlOf(prev));
        if (next) await expect(page.locator('a[rel="next"]')).toHaveAttribute('href', urlOf(next));
        expect(await page.locator('body').innerText()).not.toContain('·');
      });
    }

    test('"Show answer" opens the answer and the explanations, and the page fits 360px', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      const t = topics.tasks[0], q = topics.questions[t.questions[0]];
      await page.goto(urlOf(t), { waitUntil: 'networkidle' });
      const first = page.locator('section.q').first();
      await first.getByText('Show answer').click();
      await expect(first.getByText(`Answer: ${q.answer}.`)).toBeVisible();
      for (const k of Object.keys(q.options).filter(k => k !== q.answer)) await expect(first.getByText(`${k}: ${q.explanations[k]}`)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    });
  });
}
