// @ts-check
// Checks the deployed site, https://claude-guides.com, with the real question banks, the real license API and the
// redirects from the old github.io pages. Run after a deploy: npm run test:live
// Analytics calls are blocked and nothing is bought: the tests never open the checkout.
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests/live',
  fullyParallel: true,
  retries: 1,   // the network, not the site, is the usual reason for a one-off failure
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: process.env.LIVE_URL || 'https://claude-guides.com',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'live-desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'live-mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' }, grep: /@mobile/ },
  ],
});
