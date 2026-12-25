// Network mocks for the practice page, shared by practice.spec.js and journeys.spec.js.
const fs = require('fs');
const path = require('path');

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

// Machine translations of a free bank: tests/fixtures/translations/<code>.<lang>.json, 404 for any other.
const TRANSLATION = /exams\/([a-z]{4}-[fp])\/translations\/questions\.([a-z-]+)\.json$/;
const translationFile = (code, lang) => path.join(__dirname, '..', 'fixtures', 'translations', `${code}.${lang}.json`);

/** Answers a request for a free bank on GitHub Pages with a generated exam bank, and one for a translation with its fixture. */
function serveFree(route) {
  const url = route.request().url(), headers = { 'access-control-allow-origin': '*' };
  const tr = TRANSLATION.exec(new URL(url).pathname);
  if (tr) {
    const file = translationFile(tr[1], tr[2]);
    return fs.existsSync(file) ? route.fulfill({ path: file, headers }) : route.fulfill({ status: 404, json: {}, headers });
  }
  const code = /exams\/([a-z]{4}-[fp])\//.exec(url)[1];
  return route.fulfill({ json: bank(code, 1, 50), headers });
}

/** Mocks GitHub Pages and the worker; returns the requests the worker saw. */
async function mockNetwork(page, { keys = { 'KEY-GOOD': 'ok' }, bankStatus = 200, mail = {} } = {}) {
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
    // Email routes: mail[path] is a status to answer with (200 by default).
    if (['/v1/recover', '/v1/subscribe', '/v1/subscribe/confirm', '/v1/unsubscribe', '/v1/team'].includes(path)) {
      const status = mail[path] || 200;
      return route.fulfill({ status, json: status === 200 ? { ok: true } : { error: 'x' }, headers: cors });
    }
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
  FREE, API, CHECKOUT, CODES, GOOD,
  question, bank, serveFree, mockNetwork, withoutPremium, withPremium, storeLicense,
};
