import { expect, test } from '@playwright/test';
import { releaseServer } from '../ui-audit/release-server';

test('warm login survives removal of the old release assets with native cache and cookies', async ({ page, context }) => {
  const server = await releaseServer();
  try {
    await page.goto(server.origin + '/superadmin');
    await page.getByLabel('Email perusahaan', { exact: true }).fill('admin@example.test');
    await page.getByLabel('Kata sandi', { exact: true }).fill('test-only-password');
    server.publish();
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard Superadmin', exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __releaseAudit: string }).__releaseAudit)).toBe('B');
    expect(server.writes).toEqual(['/api/superadmin/auth/sign-in/email']);
    expect((await context.cookies()).some(({ name, httpOnly }) => name === 'audit-session' && httpOnly)).toBe(true);
    await page.getByRole('link', { name: 'Divisi', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Daftar Divisi', exact: true })).toBeVisible();
    await expect(page.locator('pre')).toHaveCount(0);
  } finally { await server.close(); }
});

for (const role of ['superadmin', 'ceo'] as const) {
  test(`${role} tab crosses a real release before loading another feature`, async ({ page }) => {
    const server = await releaseServer(role);
    try {
      await page.goto(server.origin + (role === 'ceo' ? '/ceo' : '/admin'));
      await expect(page.locator('h1')).toBeVisible();
      server.publish();
      await page.getByRole('link', { name: role === 'ceo' ? 'Agent' : 'Pengguna', exact: true }).first().click();
      await expect(page.getByRole('heading', { name: role === 'ceo' ? 'Voice Agent' : 'Daftar Pengguna', exact: true })).toBeVisible();
      await expect.poll(() => page.evaluate(() => (window as unknown as { __releaseAudit: string }).__releaseAudit)).toBe('B');
      expect(server.writes).toEqual([]);
    } finally { await server.close(); }
  });
}

test('a new release cannot discard a connected registration form', async ({ page }) => {
  const server = await releaseServer();
  try {
    await page.goto(server.origin + '/superadmin');
    await page.getByLabel('Email perusahaan', { exact: true }).fill('not-saved@example.test');
    server.publish();
    expect(await page.evaluate(() => window.__rkAssets!.recover())).toBe(false);
    await expect(page.getByLabel('Email perusahaan', { exact: true })).toHaveValue('not-saved@example.test');
    expect(server.writes).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __releaseAudit: string }).__releaseAudit)).toBe('A');
  } finally { await server.close(); }
});

test('password-manager autofill is protected without persisting its value', async ({ page }) => {
  const server = await releaseServer();
  try {
    await page.goto(server.origin + '/superadmin');
    // The test mutates the native value without React events, so finish the
    // initial session render before simulating a password manager's fill.
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Kata sandi', { exact: true }).evaluate((element) => {
      (element as HTMLInputElement).value = 'test-only-autofill-value';
    });
    server.publish();
    expect(await page.evaluate(() => window.__rkAssets!.recover())).toBe(false);
    await expect(page.getByLabel('Kata sandi', { exact: true })).toHaveValue('test-only-autofill-value');
    expect(await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).not.toContain('test-only-autofill-value');
    expect(server.writes).toEqual([]);
  } finally { await server.close(); }
});

test('a preload error without a resource URL can recover a changed release', async ({ page }) => {
  const server = await releaseServer('ceo');
  try {
    await page.goto(server.origin + '/ceo');
    await expect(page.locator('h1')).toBeVisible();
    const heading = await page.locator('h1').innerText();
    server.publish();
    await page.evaluate(() => dispatchEvent(Object.assign(new Event('vite:preloadError'), {
      payload: new TypeError('Importing a module script failed.'),
    })));
    // Reload may destroy an evaluation context between polling attempts.
    await expect(async () => {
      expect(await page.evaluate(() => (window as unknown as { __releaseAudit: string }).__releaseAudit)).toBe('B');
    }).toPass({ timeout: 10_000 });
    await expect(page.locator('h1')).toHaveText(heading);
    expect(server.writes).toEqual([]);
  } finally { await server.close(); }
});

test('recovery preserves a destination whose lazy import is still pending', async ({ page }) => {
  const server = await releaseServer('ceo');
  server.stallModule('CeoVoicePage');
  try {
    await page.goto(server.origin + '/ceo');
    await expect(page.getByRole('heading', { name: 'Dashboard CEO', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Agent', exact: true }).first().click();
    await expect.poll(() => page.evaluate(() => window.__rkAssets!.destination())).toBe('/ceo/voice');
    // Browser history is deliberately still on the old screen at this point.
    expect(new URL(page.url()).pathname).toBe('/ceo');
    server.resumeModule();
    await page.evaluate(() => { void window.__rkAssets!.recover(); });
    await expect(page.getByRole('heading', { name: 'Voice Agent', exact: true })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/ceo/voice');
    expect(server.writes).toEqual([]);
  } finally { await server.close(); }
});

test('a fragment-only recovery destination still loads the new document', async ({ page }) => {
  const server = await releaseServer('ceo');
  try {
    await page.goto(server.origin + '/ceo');
    await expect(page.locator('h1')).toBeVisible();
    server.publish();
    await page.evaluate(() => {
      window.__rkAssets!.destination = () => location.pathname + location.search + '#continue';
      void window.__rkAssets!.recover();
    });
    await expect(async () => {
      expect(await page.evaluate(() => (window as unknown as { __releaseAudit: string }).__releaseAudit)).toBe('B');
    }).toPass({ timeout: 10_000 });
    expect(new URL(page.url()).hash).toBe('#continue');
    expect(server.writes).toEqual([]);
  } finally { await server.close(); }
});
