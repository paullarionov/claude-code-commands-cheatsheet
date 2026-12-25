const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { ROOT, read } = require('./helpers');

// Site-wide pieces outside the trainer: the header on inner pages, the /team/ request form, the "updates" sign-up
// (js/subscribe.js), per-exam share images, the home page's pricing block on a phone and the language suggestion.
const SITE = 'https://claude-guides.com';
const API = 'https://cert-prep-api.paul-larionov.workers.dev';
const GUIDE = 'https://github.com/paullarionov/claude-certified-architect#study-guide';
const exams = JSON.parse(read('i18n/exams.json')).exams;

/** Answers the worker's endpoint with `status`, or fails the request; returns the request bodies it saw. */
async function mockApi(page, endpoint, status = 200) {
  const bodies = [];
  await page.route(`${API}${endpoint}`, route => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    bodies.push(JSON.parse(route.request().postData()));
    if (status === 'offline') return route.abort('internetdisconnected');
    return route.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'x' }, headers: cors });
  });
  return bodies;
}

test.describe('header on inner pages', () => {
  const cases = [['/exams/ccar-f/', 'Exams'], ['/exams/ccao-f/topics/1-1/', 'Exams'], ['/blog/mcp-production-failures.html', 'Blog'],
    ['/team/', null], ['/contributors/', null], ['/about.html', null], ['/404.html', null]];
  for (const [url, current] of cases) {
    test(`${url}: Practice, Exams, Guide (new tab), Premium, Blog${current ? `, ${current} marked current` : ''}`, async ({ page }) => {
      await page.goto(url);
      const links = page.locator('.navbar .nav-menu > li > a');
      await expect(links).toHaveText(['Practice', 'Exams', /^Guide\s*↗/, 'Premium', 'Blog']);
      expect(await links.evaluateAll(list => list.map(a => a.getAttribute('href'))))
        .toEqual(['/practice/', '/exams/', GUIDE, '/practice/#premium', '/blog/']);
      const guide = page.getByRole('link', { name: 'Guide (opens in a new tab)' });
      await expect(guide).toHaveAttribute('target', '_blank');
      await expect(guide).toHaveAttribute('rel', /noopener/);
      const marked = await links.evaluateAll(list => list.filter(a => a.getAttribute('aria-current') === 'page').map(a => a.textContent));
      expect(marked).toEqual(current ? [current] : []);
    });
  }

  for (const width of [320, 360, 375, 400, 401, 481, 560, 561, 768, 769, 1024]) {
    test(`one row, inside the screen, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/blog/mcp-production-failures.html', { waitUntil: 'networkidle' });
      const box = await page.evaluate(() => {
        const items = [...document.querySelectorAll('.navbar .nav-menu > li')].filter(li => li.offsetParent);
        const tops = new Set(items.map(li => Math.round(li.getBoundingClientRect().top)));
        const lang = document.querySelector('.navbar .nav-lang').getBoundingClientRect();
        return { rows: tops.size, count: items.length, right: lang.right, doc: document.documentElement.scrollWidth };
      });
      expect(box.rows).toBe(1);
      expect(box.count).toBe(width <= 400 ? 4 : 5);   // the external Guide link goes on narrow phones
      expect(box.right).toBeLessThanOrEqual(width);
      expect(box.doc).toBeLessThanOrEqual(width);
    });
  }
});

test.describe('/team/ request form', () => {
  const fill = async (page, email = 'lead@agency.io') => {
    await page.goto('/team/');
    await page.getByLabel('Work email').fill(email);
    await page.getByLabel('Team size').selectOption('21-50');
    await page.getByLabel('Which exams, and anything else (optional)').fill('CCAR-F for 12 people');
  };

  test('sends the request to the worker, marked as from the team page, and thanks the asker', async ({ page }) => {
    const bodies = await mockApi(page, '/v1/team');
    await fill(page);
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.locator('#team-status')).toHaveText('Thanks. We will reply to lead@agency.io.');
    expect(bodies).toEqual([{ email: 'lead@agency.io', size: '21-50', note: 'CCAR-F for 12 people', lang: 'en', source: 'team-page', website: '' }]);
    await expect(page.getByLabel('Work email')).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Send request' })).toBeEnabled();
  });

  test('a bad address is caught before anything is sent', async ({ page }) => {
    const bodies = await mockApi(page, '/v1/team');
    await fill(page, 'not-an-email');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.locator('#team-status')).toHaveText('That does not look like an email address.');
    await expect(page.getByLabel('Work email')).toBeFocused();
    expect(bodies).toEqual([]);
  });

  for (const [status, text] of [[429, 'Please wait a few minutes before trying again.'], [400, 'Check the email address and the team size.'],
    [500, 'The server did not answer. Try again in a minute.'], ['offline', 'Could not reach the server. Check your connection and try again.']]) {
    test(`server answer ${status}: says what to do and keeps what was typed`, async ({ page }) => {
      await mockApi(page, '/v1/team', status);
      await fill(page);
      await page.getByRole('button', { name: 'Send request' }).click();
      await expect(page.locator('#team-status')).toHaveText(text);
      await expect(page.locator('#team-status')).toHaveClass(/is-bad/);
      await expect(page.getByLabel('Work email')).toHaveValue('lead@agency.io');
    });
  }

  test('the honeypot is out of sight and out of the tab order', async ({ page }) => {
    await page.goto('/team/');
    const trap = page.locator('#team-form input[name="website"]');
    await expect(trap).toHaveAttribute('tabindex', '-1');
    const box = await trap.boundingBox();
    expect(box.width * box.height).toBeLessThanOrEqual(1);
  });

  test('the footer of every home page and every exam page links /team/', async ({ page }) => {
    for (const url of ['/', '/de/', ...exams.map(e => `/exams/${e.slug}/`)]) {
      await page.goto(url);
      await expect(page.locator('a[href="/team/"]').first(), url).toBeAttached();
    }
  });
});

test.describe('"Get an email when the exams change"', () => {
  for (const [url, placement] of [['/', 'home'], ['/exams/ccar-f/', 'exam'], ['/blog/mcp-production-failures.html', 'blog']]) {
    test(`${url}: the form signs up the address and confirms`, async ({ page }) => {
      const bodies = await mockApi(page, '/v1/subscribe');
      await page.goto(url);
      const slot = page.locator(`[data-subscribe="${placement}"]`);
      await expect(slot.getByRole('heading', { name: 'Get an email when the exams change' })).toBeVisible();
      await expect(slot).toHaveAttribute('role', 'region');
      const trap = await slot.locator('input[name="website"]').boundingBox();
      expect(trap.width * trap.height).toBeLessThanOrEqual(1);   // the honeypot: out of sight
      await slot.getByLabel('Your email').fill('reader@example.com');
      await slot.getByRole('button', { name: 'Subscribe' }).click();
      await expect(slot.getByRole('status')).toHaveText('Almost done: open the email we just sent and confirm your address.');
      expect(bodies).toEqual([{ email: 'reader@example.com', website: '' }]);
      await expect(slot.getByLabel('Your email')).toHaveValue('');
    });
  }

  test('a bad address is caught before anything is sent; 429 asks to wait', async ({ page }) => {
    const bodies = await mockApi(page, '/v1/subscribe', 429);
    await page.goto('/exams/ccdv-f/');
    const slot = page.locator('[data-subscribe]');
    await slot.getByLabel('Your email').fill('nope');
    await slot.getByRole('button', { name: 'Subscribe' }).click();
    await expect(slot.getByRole('status')).toHaveText('That does not look like an email address.');
    expect(bodies).toEqual([]);
    await slot.getByLabel('Your email').fill('reader@example.com');
    await slot.getByRole('button', { name: 'Subscribe' }).click();
    await expect(slot.getByRole('status')).toHaveText('Please wait a few minutes before trying again.');
  });

  test('on /ru/ it speaks Russian, with the trainer\'s own words', async ({ page }) => {
    const ru = JSON.parse(read('practice/i18n/ru.json'));
    await mockApi(page, '/v1/subscribe', 'offline');
    await page.goto('/ru/');
    const slot = page.locator('[data-subscribe]');
    await expect(slot.getByRole('heading')).toHaveText(ru['updates-title']);
    await slot.getByLabel(ru['updates-label']).fill('reader@example.com');
    await slot.getByRole('button', { name: ru['updates-button'] }).click();
    await expect(slot.getByRole('status')).toHaveText('Не удалось связаться с сервером. Проверьте подключение и попробуйте снова.');
  });
});

test.describe('per-exam share images', () => {
  for (const e of exams) {
    test(`/exams/${e.slug}/ shares its own 1200×630 image`, async ({ page }) => {
      await page.goto(`/exams/${e.slug}/`);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `${SITE}/img/og/${e.slug}.png`);
      const png = fs.readFileSync(path.join(ROOT, 'img/og', `${e.slug}.png`));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    });
  }
});

test.describe('home page on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('the hero is there at once: no entrance animation below 640px', async ({ page }) => {
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.classList.contains('m-enter'))).toBe(false);
    expect(Number(await page.locator('.hero h1, h1').first().evaluate(h => getComputedStyle(h).opacity))).toBe(1);
  });

  test('pricing: heading full width, then Premium with its refund link under the button, then Free', async ({ page }) => {
    await page.goto('/');
    const heading = await page.locator('#premium-h').boundingBox();
    const premium = await page.locator('#premium .card--plan.is-featured').boundingBox();
    const free = await page.locator('#premium .card--plan:not(.is-featured)').boundingBox();
    expect(heading.width).toBeGreaterThan(premium.width * 0.9);   // it once sat in one of twelve grid columns, a letter per line
    expect(heading.y).toBeLessThan(premium.y);
    expect(premium.y).toBeLessThan(free.y);
    const cta = await page.locator('#premium .card--plan.is-featured [data-premium-cta]').boundingBox();
    const refund = await page.locator('#premium .card--plan.is-featured .plan__refund').boundingBox();
    expect(refund.y).toBeGreaterThan(cta.y + cta.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  });
});

test.describe('home page on a wide screen', () => {
  test('the hero entrance runs from 640px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.classList.contains('m-enter'))).toBe(true);
  });
});

test.describe('language suggestion on scroll', () => {
  test.use({ locale: 'ru-RU' });

  test('goes away once the reader scrolls past most of the first screen', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.lang-suggest')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, window.innerHeight * 0.3));
    await page.waitForTimeout(100);
    await expect(page.locator('.lang-suggest')).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, window.innerHeight));
    await expect(page.locator('.lang-suggest')).toHaveCount(0);
  });
});
