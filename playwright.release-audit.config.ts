import { defineConfig, devices } from '@playwright/test';
import base from './playwright.ui-audit.config';

export default defineConfig({
  ...base, testDir: './release-audit', testMatch: '*.spec.ts', webServer: undefined,
  globalSetup: './ui-audit/build-release-fixtures.ts',
  outputDir: 'test-results/release-transitions',
  reporter: [['list'], ['json', { outputFile: 'test-results/release-transitions/results.json' }]],
  use: { ...base.use, launchOptions: {} },
  projects: [
    ...(base.projects ?? []).map((project) => ({ ...project,
      use: { ...project.use, launchOptions: base.use?.launchOptions } })),
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'] } },
    { name: 'webkit-mobile', use: { ...devices['iPhone 13'] } },
    { name: 'firefox-desktop', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox-narrow', use: { browserName: 'firefox', viewport: { width: 390, height: 844 } } },
  ],
});
