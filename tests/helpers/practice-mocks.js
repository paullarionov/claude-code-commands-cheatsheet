// Network mocks for the practice page, shared by practice.spec.js and journeys.spec.js.
const fs = require('node:fs');
const path = require('node:path');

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
  const file = path.join(__dirname, '../fixtures/ccar-f-practical', `questions.${lang}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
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

module.exports = {
  FREE, API, CHECKOUT, CODES, GOOD, PRACTICAL_URL,
  question, bank, practicalFixture, serveFree, mockNetwork, withoutPremium, withPremium, storeLicense,
};
