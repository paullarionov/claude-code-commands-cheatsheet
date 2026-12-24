const { test, expect } = require('@playwright/test');
const { pageUrls } = require('./helpers');

// Runs under the "mobile" project (iPhone 13, 390px).
test.describe('mobile layout', () => {
  for (const url of pageUrls()) {
    test(`${url} does not scroll horizontally`, async ({ page }) => {
      await page.goto(url, { waitUntil: 'networkidle' });

      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        win: window.innerWidth,
        // Anything wider than the viewport must sit inside its own scroll container.
        offenders: [...document.querySelectorAll('body *')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.right <= window.innerWidth + 1) return false;
            for (let p = el.parentElement; p; p = p.parentElement) {
              const ox = getComputedStyle(p).overflowX;
              if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return false;
            }
            return true;
          })
          .slice(0, 5)
          .map((el) => `${el.tagName}.${el.className}`.slice(0, 60)),
      }));

      expect(overflow.offenders, `overflowing elements on ${url}`).toEqual([]);
      expect(overflow.doc, `document scrolls horizontally on ${url}`).toBeLessThanOrEqual(overflow.win + 1);
    });

    test(`${url} keeps the navbar usable`, async ({ page }) => {
      await page.goto(url, { waitUntil: 'networkidle' });

      const nav = page.locator('nav.navbar, header.nav');
      await expect(nav).toBeVisible();
      const box = await nav.boundingBox();
      expect(box.width).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth) + 1);
    });
  }
});

// The largest empty vertical band inside <main>: a section stretched past its content shows as one.
function emptyBand() {
  const main = document.querySelector('main') || document.body;
  const sel = 'h1,h2,h3,h4,p,li,img,svg,button,a,input,select,textarea,figure,pre,table,dd,dt,summary,blockquote,label,video,canvas,code';
  const own = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const boxed = (e) => {
    const cs = getComputedStyle(e);
    return e.getBoundingClientRect().height < 700 && (cs.backgroundImage !== 'none' || (cs.borderTopWidth !== '0px' && cs.borderTopStyle !== 'none'));
  };
  const rects = [...main.querySelectorAll('*')]
    .filter((e) => e.matches(sel) || own(e) || boxed(e))
    .filter((e) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return cs.visibility !== 'hidden' && +cs.opacity !== 0 && r.width > 0 && r.height > 0; })
    .map((e) => { const r = e.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; })
    .sort((a, b) => a[0] - b[0]);
  let end = rects.length ? rects[0][1] : 0, band = 0, at = 0;
  for (const [top, bottom] of rects) { if (top - end > band) { band = top - end; at = end; } end = Math.max(end, bottom); }
  return { band: Math.round(band), at: Math.round(at) };
}

test.describe('mobile layout: no blank screens', () => {
  for (const url of pageUrls()) {
    test(`${url} has no empty band taller than 180px`, async ({ page }) => {
      await page.goto(url, { waitUntil: 'networkidle' });
      const { band, at } = await page.evaluate(emptyBand);
      expect(band, `${band}px of nothing at y=${at} on ${url}`).toBeLessThanOrEqual(180);
    });
  }
});

test.describe('mobile layout: home page', () => {
  const homes = pageUrls().filter((u) => /^\/([a-z]{2}(-[a-z]{2})?\/)?index\.html$/.test(u));
  test('there is a home page per language', () => expect(homes.length).toBe(18));
  for (const url of homes) {
    test(`${url}: sections take the height of what they hold, and the unreadable track diagram is hidden`, async ({ page }) => {
      await page.goto(url, { waitUntil: 'networkidle' });
      const forced = await page.evaluate(() => [...document.querySelectorAll('main > section:not(.hero)')]
        .filter((s) => parseFloat(getComputedStyle(s).minHeight) > window.innerHeight + 1).map((s) => s.id));
      expect(forced, 'sections held at more than one screen').toEqual([]);
      await expect(page.locator('#exams .tracks')).toBeHidden();
      await expect(page.locator('#exams .xw__rows li, #exams li').first()).toBeVisible();
    });
  }
});

test.describe('mobile layout: practice trainer', () => {
  const { mockNetwork, withPremium, storeLicense } = require('./helpers/practice-mocks');
  const fs = require('fs');
  const path = require('path');
  const langs = fs.readdirSync(path.join(__dirname, '..', 'practice', 'i18n')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

  test('"I have a license key" on an exam page brings the key field on screen', async ({ page }) => {
    await withPremium(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccar-f');
    await page.getByRole('button', { name: 'I have a license key' }).click();
    await expect(page.locator('#license-key')).toBeFocused();
    await expect(page.locator('#license-key')).toBeInViewport();
  });

  test('after checking an answer the next step is on screen without scrolling', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/practice/#/ccar-f');
    await page.getByRole('button', { name: /Start practice/ }).click();
    await page.locator('label.opt').nth(1).click();
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.getByRole('button', { name: 'Next question' })).toBeInViewport();
  });

  test('an exam can be taken and submitted on a phone, its controls always on screen', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/practice/#/ccar-f');
    await page.getByLabel('10 questions').check();
    await page.getByRole('button', { name: 'Start exam' }).click();
    for (let i = 0; i < 10; i++) {
      await page.locator('label.opt').first().click();
      if (i < 9) {
        await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeInViewport();
        await page.getByRole('button', { name: 'Next', exact: true }).click();
      }
    }
    await page.locator('#primary').click();
    await page.locator('dialog[open]').getByRole('button', { name: 'Submit exam' }).click();
    await expect(page).toHaveURL(/#\/ccar-f\/results$/);
    await expect(page.locator('.score, h1').first()).toContainText('correct');
  });

  for (const lang of langs) {
    test(`${lang}: the trainer home and an exam page fit a 320px screen`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await withPremium(page);
      await mockNetwork(page);
      for (const hash of ['', '#/ccdv-p', '#/ccar-f']) {
        await page.goto(`/practice/?lang=${lang}${hash}`);
        await expect(page.locator(hash ? '.premium-pitch' : '.exam-row').first()).toBeVisible();
        const wide = await page.evaluate(() => ({
          doc: document.documentElement.scrollWidth,
          win: document.documentElement.clientWidth,
          offenders: [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
            .slice(0, 3).map((e) => `${e.tagName}.${e.className} "${(e.textContent || '').trim().slice(0, 30)}"`),
        }));
        expect(wide.offenders, `${lang} ${hash || 'home'}`).toEqual([]);
        expect(wide.doc, `${lang} ${hash || 'home'} scrolls sideways`).toBeLessThanOrEqual(wide.win);
      }
    });
  }

  test('a Premium user\'s exam page fits a 320px screen too', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await withPremium(page);
    await storeLicense(page);
    await mockNetwork(page);
    await page.goto('/practice/#/ccar-f');
    await expect(page.getByRole('button', { name: /Start practice \(150/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
