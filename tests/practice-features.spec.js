// The trainer's domain gap snapshot, shared question sets, files to keep or send (report, cheat sheet, renewal
// reminder), the price contract with js/ny-promo.js, hreflang, the header and the notes around the results.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { mockNetwork, withoutPremium, withPremium } = require('./helpers/practice-mocks');

// The mocked banks have two domains: odd question numbers are "Domain one", even ones "Domain two"; A is always right.
const LANGS = ['en', 'ar', 'de', 'es', 'fr', 'he', 'hi', 'it', 'ja', 'ko', 'pt-br', 'ru', 'tr', 'uk', 'ur', 'vi', 'zh', 'zh-tw'];

// Analytics only runs on the live site; this stand-in records what the page sends.
const recordEvents = page => page.addInitScript(() => {
  window.__events = [];
  window.posthog = { capture: (event, props) => window.__events.push([event, props]) };
});
const events = page => page.evaluate(() => window.__events.map(([name]) => name));

// Answers the question on screen in practice mode: right (A) or wrong (B), then moves on.
async function answer(page, right) {
  await page.locator('label.opt').nth(right ? 0 : 1).click();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.locator('#primary').click();   // Next question, or See results on the last one
}

async function readDownload(download) {
  return fs.readFileSync(await download.path(), 'utf8');
}

async function free(page) {
  await mockNetwork(page);
  await withoutPremium(page);
  await recordEvents(page);
}

test.describe('trainer features', () => {
  test('head: an hreflang alternate for each of the 18 languages plus x-default', async ({ page }) => {
    await free(page);
    await page.goto('/practice/');
    const links = page.locator('head link[rel="alternate"][hreflang]');
    await expect(links).toHaveCount(19);
    const hrefs = await links.evaluateAll(list => list.map(link => [link.hreflang, link.href]));
    expect(hrefs.map(([, href]) => href)).toEqual([...LANGS.map(code => `https://claude-guides.com/practice/?lang=${code}`), 'https://claude-guides.com/practice/']);
    expect(hrefs.map(([code]) => code)).toContain('pt-BR');
    expect(hrefs.map(([code]) => code)).toContain('zh-Hant');
    expect(hrefs[hrefs.length - 1][0]).toBe('x-default');
  });

  test('header: Practice, Exams, Guide (external), Premium, Blog and the language menu', async ({ page }) => {
    await mockNetwork(page);
    await withPremium(page);
    await page.goto('/practice/');
    const items = page.locator('.navbar .nav-menu > li:not([hidden]) > a');
    await expect(items).toHaveText(['Practice', 'Exams', /^Guide\s*↗/, 'Premium', 'Blog']);
    await expect(items.nth(0)).toHaveAttribute('aria-current', 'page');
    await expect(items.nth(1)).toHaveAttribute('href', '/exams/');
    await expect(items.nth(2)).toHaveAttribute('href', 'https://github.com/paullarionov/claude-certified-architect#study-guide');
    await expect(items.nth(2)).toHaveAttribute('target', '_blank');
    await expect(items.nth(2)).toHaveAttribute('rel', /noopener/);
    await expect(items.nth(3)).toHaveAttribute('href', '#premium');
    await expect(page.locator('.navbar .nav-lang')).toBeVisible();
    await items.nth(3).click();
    await expect(page.locator('#premium-title')).toBeFocused();
  });

  test('snapshot: the #/<code>/check link explains the check, runs 3 questions a domain and ends on a plan', async ({ page }) => {
    await free(page);
    await page.goto('/practice/#/ccar-f/check');
    await expect(page.locator('h1')).toHaveText('Domain gap snapshot');
    await expect(page.locator('.lede')).toContainText('3 free questions from each domain, 6 questions in all');
    await page.locator('#snapshot-start').click();
    await expect(page.locator('.session-name')).toHaveText('CCAR-F: Domain gap snapshot');
    await expect(page.locator('h1')).toHaveText('Question 1 of 6');
    for (let i = 0; i < 6; i++) {
      const domain = await page.locator('.q-head p.muted').first().textContent();
      await answer(page, domain === 'Domain one');
    }
    const result = page.locator('.snapshot-result');
    await expect(result.locator('.domain-list li', { hasText: 'Domain one' }).locator('.status')).toHaveText('Strong');
    await expect(result.locator('.domain-list li', { hasText: 'Domain two' }).locator('.status')).toHaveText('Weak');
    await expect(result.locator('.plan li')).toHaveCount(1);
    await expect(result.getByRole('link', { name: /exam page/ })).toHaveAttribute('href', '/exams/ccar-f/#task-statements');
    // The plan's drill is the readiness panel's drill: a practice session on that domain only.
    await result.getByRole('button', { name: 'Drill Domain two' }).click();
    await expect(page.locator('.session-name')).toHaveText('CCAR-F: Practice');
    await expect(page.locator('.q-head p.muted').first()).toHaveText('Domain two');
    expect(await events(page)).toEqual(expect.arrayContaining(['snapshot_started', 'snapshot_finished']));
    const finished = await page.evaluate(() => window.__events.find(([name]) => name === 'snapshot_finished')[1]);
    expect(finished).toMatchObject({ exam: 'ccar-f', answered: 6, percent: 50, weak: 1 });
  });

  test('snapshot: offered on the exam page next to practice and exam mode', async ({ page }) => {
    await free(page);
    await page.goto('/practice/#/ccdv-f');
    const panel = page.locator('.panel.snapshot');
    await expect(panel).toContainText('Domain gap snapshot');
    await panel.getByRole('button', { name: 'Start the domain check' }).click();
    await expect(page.locator('.session-name')).toHaveText('CCDV-F: Domain gap snapshot');
    const started = await page.evaluate(() => window.__events.find(([name]) => name === 'snapshot_started')[1]);
    expect(started).toMatchObject({ exam: 'ccdv-f', questions: 6, from: 'exam_page' });
  });

  test('set link: runs exactly the listed free questions, ignores unknown ids, ends on the results', async ({ page }) => {
    await free(page);
    await page.goto('/practice/#/ccar-f/set/ccar-f-003,nope,ccar-f-001,ccar-f-003,ccdv-f-002');
    await expect(page.locator('h1')).toHaveText('Question set');
    await expect(page.locator('.lede')).toContainText('2 questions from the free CCAR-F questions');
    await expect(page.locator('main')).toContainText('2 questions in the link could not be used');
    await page.locator('#set-start').click();
    await expect(page.locator('.session-name')).toHaveText('CCAR-F: Question set');
    await expect(page.locator('.question, legend').first()).toContainText('ccar-f-003');
    await answer(page, true);
    await expect(page.locator('legend')).toContainText('ccar-f-001');
    await answer(page, false);
    await expect(page.locator('h1.score')).toHaveText('50% correct');
    await expect(page).toHaveURL(/#\/ccar-f\/results$/);
  });

  test('set link: at most 20 questions; a link with none left says so', async ({ page }) => {
    await free(page);
    const ids = Array.from({ length: 25 }, (_, i) => `ccar-f-${String(i + 1).padStart(3, '0')}`).join(',');
    await page.goto(`/practice/#/ccar-f/set/${ids}`);
    await expect(page.locator('.lede')).toContainText('20 questions');
    await page.goto('/practice/#/ccar-f/set/zzz,ccar-f-999');
    await expect(page.locator('main')).toContainText('None of the questions in this link were found');
    await expect(page.locator('#set-start')).toHaveCount(0);
  });

  test('interview set and saved questions: copy a fixed set link', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await free(page);
    await page.addInitScript(() => localStorage.setItem('claude-cert-practice:stars', JSON.stringify({ 'ccar-f-007': true, 'ccar-f-010': true })));
    await page.goto('/practice/#/ccar-f');
    const sets = page.locator('section.sets');
    await expect(sets).toContainText('a fixed pick of 6 questions');
    await sets.getByRole('button', { name: 'Copy link' }).click();
    await expect(sets.getByRole('button', { name: 'Copied' })).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const match = /\/practice\/#\/ccar-f\/set\/([a-z0-9,-]+)$/.exec(link);
    expect(match).not.toBeNull();
    const ids = match[1].split(',');
    expect(ids).toHaveLength(6);
    expect(new Set(ids.map(id => Number(id.slice(-3)) % 2)).size).toBe(2);   // both domains
    await expect(sets.getByRole('link', { name: 'Open the set' })).toHaveAttribute('href', `#/ccar-f/set/${match[1]}`);
    // The same pick after a reload: a tech lead can send it again.
    await page.reload();
    await page.locator('section.sets').getByRole('button', { name: 'Copy link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);

    await expect(page.locator('section.sets')).toContainText('Your 2 saved free questions');
    await page.getByRole('button', { name: 'Copy as a set link' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#\/ccar-f\/set\/ccar-f-007,ccar-f-010$/);
  });

  test('results: report, mistakes cheat sheet (Markdown and printable) and a renewal reminder download', async ({ page }) => {
    await free(page);
    await page.goto('/practice/#/ccar-f/set/ccar-f-001,ccar-f-002,ccar-f-003');
    await page.locator('#set-start').click();
    await answer(page, true);
    await answer(page, false);
    await answer(page, true);
    await expect(page.locator('h1.score')).toHaveText('67% correct');
    await expect(page.getByRole('link', { name: /Passed your exam\? Tell others how you prepared/ }))
      .toHaveAttribute('href', 'https://github.com/paullarionov/claude-certified-architect/discussions');
    await expect(page.getByRole('link', { name: 'Team access' })).toHaveAttribute('href', '/team/');

    let [download] = await Promise.all([page.waitForEvent('download'), page.locator('#report-download').click()]);
    expect(download.suggestedFilename()).toMatch(/^ccar-f-practice-report-\d{4}-\d{2}-\d{2}\.html$/);
    const report = await readDownload(download);
    expect(report).toMatch(/^<!doctype html>/);
    expect(report).toContain('<title>CCAR-F practice report</title>');
    expect(report).toContain('Not an official score.');
    expect(report).toContain('Questions answered: 3 of 50');
    expect(report).toContain('Missed on the last try: 1');
    expect(report).toContain('Latest session: 67% correct (2 of 3)');
    expect(report).toContain('Domain one</th><td>50%</td><td>2 of 2, 100%');
    expect(report).toContain('href="https://claude-guides.com/practice/#/ccar-f"');

    [download] = await Promise.all([page.waitForEvent('download'), page.locator('#cheatsheet-md').click()]);
    expect(download.suggestedFilename()).toMatch(/^ccar-f-mistakes-cheat-sheet-\d{4}-\d{2}-\d{2}\.md$/);
    const md = await readDownload(download);
    expect(md).toContain('# CCAR-F mistakes cheat sheet');
    expect(md).toContain('## 1. Domain two (ccar-f-002)');
    expect(md).toContain('**Correct answer: A.** Right');
    expect(md).toContain('*Why:* Because.');
    expect(md).toContain('[Intro](https://platform.claude.com/docs/en/intro)');   // the docs page, not its raw markdown
    expect(md).not.toContain('ccar-f-001');   // answered right and not saved

    [download] = await Promise.all([page.waitForEvent('download'), page.locator('#cheatsheet-html').click()]);
    const html = await readDownload(download);
    expect(download.suggestedFilename()).toMatch(/\.html$/);
    expect(html).toContain('<h1>CCAR-F mistakes cheat sheet</h1>');
    expect(html).toContain('<a href="https://platform.claude.com/docs/en/intro">Intro</a>');

    await page.getByText('Passed the exam? Add a renewal reminder').click();
    await expect(page.locator('#renewal-download')).toBeDisabled();
    await page.locator('#passed-date').fill('2026-03-31');
    await expect(page.locator('#renewal-download')).toBeEnabled();
    [download] = await Promise.all([page.waitForEvent('download'), page.locator('#renewal-download').click()]);
    expect(download.suggestedFilename()).toBe('ccar-f-renewal-reminder.ics');
    const ics = (await readDownload(download)).replace(/\r\n /g, '');   // unfold
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(ics).toContain('DTSTART;VALUE=DATE:20270228');   // 31 March + 11 months: the end of February
    expect(ics).toContain('DTEND;VALUE=DATE:20270301');
    expect(ics).toContain('TRIGGER:-P14D');
    expect(ics).toContain('https://claude-guides.com/blog/claude-certification-retake-renewal-passing-score.html');
    expect(ics).toContain('https://claude-guides.com/exams/ccar-f/');
    expect((await readDownload(download)).split('\r\n').every(line => Buffer.byteLength(line) <= 75)).toBe(true);   // folded at 75 bytes

    expect(await events(page)).toEqual(expect.arrayContaining(['report_downloaded', 'cheatsheet_downloaded', 'renewal_reminder_downloaded']));
    const cheat = await page.evaluate(() => window.__events.filter(([name]) => name === 'cheatsheet_downloaded').map(([, p]) => p.format));
    expect(cheat).toEqual(['md', 'html']);
  });

  test('readiness panel: the report and the reminder; a passed date adds "Changed since my exam"', async ({ page }) => {
    await free(page);
    await page.addInitScript(() => {
      const at = Date.now();
      localStorage.setItem('claude-cert-practice:history', JSON.stringify({ 'ccar-f-001': { ok: true, at, streak: 1 }, 'ccar-f-002': { ok: false, at, streak: 0 } }));
    });
    await page.goto('/practice/#/ccar-f');
    const panel = page.locator('.readiness');
    const [download] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Download report' }).click()]);
    expect(await readDownload(download)).toContain('Questions answered: 2 of 50');
    await expect(page.locator('input[name=set][value=changed]')).toHaveCount(0);
    await panel.getByText('Passed the exam? Add a renewal reminder').click();
    await page.locator('#passed-date').fill('2026-06-15');   // before the mocked exam guide of 2026-12-01: every question counts
    await Promise.all([page.waitForEvent('download'), page.locator('#renewal-download').click()]);
    const changed = page.locator('label.check', { hasText: 'Changed since my exam on 15 June 2026' });
    await expect(changed).toContainText('50');
    await changed.click();
    await expect(page.getByRole('button', { name: 'Start practice (50 questions)' })).toBeVisible();
    // After the guide's date, only volatile questions re-checked since then; the mocked bank has none.
    await page.locator('#passed-date').fill('2026-12-22');
    await page.reload();
    await expect(page.locator('input[name=set][value=changed]')).toBeDisabled();
  });

  test('every Premium price sits in its own [data-premium-price] element', async ({ page }) => {
    await mockNetwork(page);
    await withPremium(page);
    for (const hash of ['#/', '#/ccar-f']) {
      await page.goto('/practice/' + hash);
      await expect(page.locator('#buy, .premium-pitch').first()).toBeVisible();
      const loose = await page.evaluate(() => {
        const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
        const out = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          // js/ny-promo.js may already have put a struck-through price and the offer price inside the element.
          if (node.textContent.includes('$29') && !(node.textContent.trim() === '$29' && node.parentElement.closest('[data-premium-price]'))) out.push(node.textContent);
        }
        return out;
      });
      expect(loose).toEqual([]);
      expect(await page.locator('main [data-premium-price]').count()).toBeGreaterThan(1);
    }
  });

  test('another interface language: a note that the questions are in English, the new strings translated', async ({ page }) => {
    await free(page);
    await page.goto('/practice/?lang=de#/ccar-f/check');
    await expect(page.locator('h1')).not.toHaveText('Domain gap snapshot');
    await page.locator('#snapshot-start').click();
    await expect(page.locator('.english-note')).toBeVisible();   // the questions stay English: say so
    await expect(page.locator('.english-note')).toHaveText(require('../practice/i18n/de.json')['home-questions-english']);
  });

  test('right to left and a 320px phone: the new screens fit', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await free(page);
    for (const url of ['/practice/?lang=ar#/ccar-f', '/practice/?lang=ar#/ccar-f/check', '/practice/?lang=en#/ccar-f/set/ccar-f-001,ccar-f-002']) {
      await page.goto(url);
      await expect(page.locator('main h1')).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, url).toBeLessThanOrEqual(0);
    }
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });
});
