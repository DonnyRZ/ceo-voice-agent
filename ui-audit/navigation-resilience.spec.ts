import { expect, test } from '@playwright/test';
import { screens } from './catalog';
import { identity } from './data';
import { screenFixture } from './asset-fault-fixture';
import { mockVoiceApp, openVoice, startVoice } from '../e2e/ceo/voice-fixture';

for (const role of ['member', 'superadmin', 'ceo'] as const) {
  const path = { member: '/', superadmin: '/admin', ceo: '/ceo' }[role];
  test(`${role} recovers a session service error without losing its route`, async ({ page }) => {
    await screenFixture(page, screens.find((screen) => screen.role === role)!);
    let unavailable = true;
    await page.route('**/api/session', (route) => route.fulfill({
      status: unavailable ? 503 : 200, json: unavailable ? { message: 'Temporarily unavailable' } : { user: identity(role) },
    }));
    await page.goto(path);
    await expect(page.getByText('Sesi tidak dapat diperiksa.', { exact: true })).toBeVisible();
    unavailable = false;
    await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
    await expect(page.locator('h1')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(path);
  });

  test(`${role} rejected session redirects to the correct login`, async ({ page }) => {
    await screenFixture(page, screens.find((screen) => screen.role === role)!);
    await page.route('**/api/session', (route) => route.fulfill({ status: 401, json: {} }));
    await page.goto(path);
    await expect(page).toHaveURL(role === 'superadmin' ? /\/superadmin$/ : /\/login$/);
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
  });
}

for (const screen of screens.filter(({ id }) => id !== 'offline')) {
  test(`${screen.id} malformed API response cannot expose a framework crash`, async ({ page }) => {
    await screenFixture(page, screen);
    await page.route('**/api/**', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/session' || route.request().method() !== 'GET') return route.fallback();
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"unfinished":' });
    });
    await page.goto(screen.path);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.getByText('Unexpected Application Error!', { exact: true })).toHaveCount(0);
    await expect(page.locator('pre')).toHaveCount(0);
    // Query failures finish, rather than leaving an apparently live spinner.
    await expect(page.locator('[role="status"]').filter({ hasText: /Memuat|Memeriksa/ })).toHaveCount(0);
  });
}

test('asset recovery cannot discard connected form edits or replay a submission', async ({ page }) => {
  await screenFixture(page, screens.find(({ id }) => id === 'superadmin-login')!);
  let writes = 0;
  await page.route('**/api/**', (route) => {
    if (route.request().method() !== 'GET') writes++;
    return route.fallback();
  });
  await page.goto('/superadmin');
  const email = page.getByLabel('Email perusahaan', { exact: true });
  await email.fill('unsaved@example.test');
  const reloaded = await page.evaluate(() => window.__rkAssets!.recover());
  expect(reloaded).toBe(false);
  await expect(email).toHaveValue('unsaved@example.test');
  expect(writes).toBe(0);
});

test('a stuck lazy route is bounded and recovers without waiting forever', async ({ page }) => {
  await screenFixture(page, screens.find(({ id }) => id === 'superadmin-login')!);
  let documents = 0;
  await page.addInitScript(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      original(handler, delay === 20_000 ? 250 : delay, ...args)) as typeof window.setTimeout;
  });
  await page.route('**/*', async (route) => {
    if (route.request().isNavigationRequest()) documents++;
    if (/\/assets\/SuperadminLoginPage-[^/]+\.js$/.test(new URL(route.request().url()).pathname) && documents === 1) {
      // Keep the first import pending. The second document gets the real build.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return route.abort().catch(() => {});
    }
    return route.fallback();
  });
  await page.goto('/superadmin');
  await expect.poll(() => documents).toBe(2);
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
});

test('module evaluation errors have a safe recovery screen and an explicit retry', async ({ page }) => {
  await screenFixture(page, screens.find(({ id }) => id === 'superadmin-login')!);
  let documents = 0;
  await page.route('**/*', async (route) => {
    if (route.request().isNavigationRequest()) documents++;
    if (documents === 1 && /\/assets\/SuperadminLoginPage-[^/]+\.js$/.test(new URL(route.request().url()).pathname)) {
      const response = await route.fetch();
      return route.fulfill({ response, body: (await response.text()) + '\nthrow Error("test-only private stack detail");' });
    }
    return route.fallback();
  });
  await page.goto('/superadmin');
  await expect(page.getByRole('heading', { name: 'Mari sambungkan kembali' })).toBeVisible();
  await expect(page.getByText('test-only private stack detail', { exact: false })).toHaveCount(0);
  expect(documents).toBe(1);
  await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
  expect(documents).toBe(2);
});

test('asset recovery never reloads an in-flight mutation', async ({ page }) => {
  await screenFixture(page, screens.find(({ id }) => id === 'admin-account')!);
  let writes = 0;
  await page.route('**/api/auth/sign-out', () => { writes++; });
  await page.goto('/admin/account');
  await page.getByRole('button', { name: 'Keluar', exact: true }).click();
  await expect.poll(() => writes).toBe(1);
  expect(await page.evaluate(() => window.__rkAssets!.canReload())).toBe(false);
  expect(await page.evaluate(() => window.__rkAssets!.recover())).toBe(false);
  expect(writes).toBe(1);
  expect(new URL(page.url()).pathname).toBe('/admin/account');
});

test('asset recovery cannot interrupt an active voice session', async ({ page }) => {
  const voice = await mockVoiceApp(page);
  await openVoice(page);
  await startVoice(page);
  expect(await page.evaluate(() => window.__rkAssets!.canReload())).toBe(false);
  expect(await page.evaluate(() => window.__rkAssets!.recover())).toBe(false);
  await expect(page.getByRole('button', { name: 'Akhiri sesi', exact: true })).toBeVisible();
  expect(voice.closed).toEqual([]);
  expect(voice.providerRequests).toEqual([]);
});
