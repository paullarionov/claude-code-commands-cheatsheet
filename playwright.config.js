// @ts-check
const { defineConfig, devices } = require('@playwright/test');

const PORT = 8899;

module.exports = defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
    // The practice page registers a service worker, and page.route cannot see requests a worker makes.
    // Tests that need the worker turn it back on with test.use({ serviceWorkers: 'allow' }).
    serviceWorkers: 'block',
    // The New Year offer (js/ny-promo.js) has one deadline for everyone, so on the real clock it would change prices,
    // checkout links and cover controls the tests click: every test starts with it switched off (local hosts only).
    // tests/ny-promo.spec.js starts from empty storage instead.
    storageState: { cookies: [], origins: [{ origin: `http://127.0.0.1:${PORT}`, localStorage: [{ name: 'claude-guides:promo-off', value: '1' }] }] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: [/responsive\.spec\.js/, /[\\/]live[\\/]/] },   // live/: the deployed site, npm run test:live
    // iPhone 13 defaults to WebKit, but CI only installs Chromium: keep the viewport/UA, swap the engine.
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' }, testMatch: /responsive\.spec\.js/ },
  ],
  webServer: {
    // The site is plain static files served from the repo root, same as GitHub Pages.
    // http.server's default listen backlog is 5: parallel workers loading image-heavy
    // pages overflowed it and got ERR_CONNECTION_RESET. 128 matches a normal server.
    command: `python3 -c "import http.server as h; h.ThreadingHTTPServer.request_queue_size = 128; h.test(HandlerClass=h.SimpleHTTPRequestHandler, ServerClass=h.ThreadingHTTPServer, port=${PORT}, bind='127.0.0.1')"`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
  },
});
