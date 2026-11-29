import { expect, test, type Page } from '@playwright/test';
import { identity } from './data';
import { mockScreen } from './fixture';

type Release = 'changed' | 'same' | 'offline' | 'stale-document' | 'blocked-storage' | 'alternating';

async function scenario(page: Page, kind: 'css' | 'js', release: Release) {
  await mockScreen(page, 'superadmin');
  let signedIn = false;
  let failed = false;
  let documents = 0;
  let checks = 0;
  let entryName = '';
  await page.route('**/manifest.webmanifest', (route) => route.fulfill({ json: { name: 'Ruang Kerja' } }));
  await page.route('**/api/session', (route) => route.fulfill({
    status: signedIn ? 200 : 401, json: signedIn ? { user: identity('superadmin') } : {},
  }));
  await page.route('**/api/superadmin/auth/sign-in/email', (route) => {
    signedIn = true;
    return route.fulfill({ json: {} });
  });
  if (release === 'blocked-storage') {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
    });
  }
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const document = request.isNavigationRequest();
    const check = !document && url.pathname === '/' && request.headers().accept === 'text/html';
    if (document || check) {
      if (document) documents++;
      if (check) checks++;
      if (check && release === 'offline') return route.abort('internetdisconnected');
      const response = await route.fetch();
      let body = await response.text();
      const entry = body.match(/<script\b[^>]*\bsrc="([^\"]+)"/);
      if (entry) entryName = new URL(entry[1], url.origin).pathname.split('/').pop()!;
      // A published document has a new entry URL, but serves the same real test build.
      // stale-document models a proxy still returning the old document on reload.
      if (failed && release !== 'same' && (check || !['stale-document', 'alternating'].includes(release))) {
        // A release stays stable within a document lifetime. Duplicate preload
        // failures must not publish another synthetic release on every read.
        const version = release === 'alternating' && documents === 2 ? 'other' : 'next';
        body = body.replace(/(<script\b[^>]*\bsrc=")([^\"]+)(")/,
          (_match, prefix, src, suffix) => `${prefix}${src}?release=${version}${suffix}`);
      }
      return route.fulfill({ response, body });
    }
    if (documents > 1 && release === 'changed' && url.pathname.endsWith('.js')) {
      const response = await route.fetch();
      // Lazy chunks import React/router exports from the entry. Keep those imports
      // on the same new module URL instead of creating two React instances.
      const body = (await response.text()).replaceAll(entryName, `${entryName}?release=next`);
      return route.fulfill({ response, body });
    }
    if (new RegExp(`/assets/AdminLayout-[^/]+\\.${kind}$`).test(url.pathname)) {
      // A failed modulepreload can be retried by the browser's real import.
      // Keep the old module absent for the whole original document.
      if (documents === 1 || release !== 'changed') {
        failed = true;
        return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Removed old chunk' });
      }
    }
    return route.fallback();
  });
  await page.goto('/superadmin');
  await page.getByLabel('Email perusahaan', { exact: true }).fill('admin@example.test');
  await page.getByLabel('Kata sandi', { exact: true }).fill('test-only-password');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  return { documents: () => documents, checks: () => checks };
}

for (const kind of ['css', 'js'] as const) {
  test(`old Superadmin ${kind} chunk reloads the new release after login and preserves access`, async ({ page }) => {
    const state = await scenario(page, kind, 'changed');
    await expect(page.getByRole('heading', { name: 'Dashboard Superadmin', exact: true })).toBeVisible();
    await expect.poll(state.documents).toBe(2);
    expect(state.checks()).toBeGreaterThanOrEqual(1);
    await expect(page.getByText('Unexpected Application Error!', { exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'Divisi', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Daftar Divisi', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Pengguna', exact: true }).first().click();
    await page.getByRole('link', { name: 'Undang pengguna', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Undang Pengguna', exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(state.documents()).toBe(2);
    await page.screenshot({ path: test.info().outputPath(`recovered-admin-${kind}.png`), fullPage: true });
  });
}

for (const release of ['same', 'offline', 'stale-document', 'blocked-storage', 'alternating'] as const) {
  test(`failed preload with ${release} shows recovery without an endless reload`, async ({ page }) => {
    const state = await scenario(page, 'css', release);
    await expect(page.getByRole('heading', { name: 'Mari sambungkan kembali', exact: true })).toBeVisible();
    await expect(page.getByText('Unexpected Application Error!', { exact: true })).toHaveCount(0);
    const expectedDocuments = release === 'alternating' ? 3 : release === 'stale-document' ? 2 : 1;
    if (release === 'offline') await expect.poll(state.checks).toBeGreaterThanOrEqual(1);
    // Multiple failed preloads may issue another read after an earlier check
    // settles. The safety contract is bounded document reloads, not an exact
    // count of read-only release checks; networkidle also rejects a fetch loop.
    else await expect.poll(state.checks).toBeGreaterThanOrEqual(expectedDocuments);
    await page.waitForLoadState('networkidle');
    expect(state.documents()).toBe(expectedDocuments);
  });
}
