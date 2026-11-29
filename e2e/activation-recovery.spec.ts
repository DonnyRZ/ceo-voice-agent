import { expect, test, type Page } from '@playwright/test';
import { activationRecoveryServer } from './activation-recovery-server';
import { randomBytes, randomUUID } from 'node:crypto';
import { invitationLink, requireLocalSmtp } from './admin/mailpit';
import { signInAdmin, checkViewport } from './admin/session';
import { submitLogin } from './session';

async function controlWorker(page: Page, origin: string) {
  await page.goto(origin + '/sw-setup');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

for (const offline of [false, true]) test(`activation retry preserves destination when ${offline ? 'offline' : 'only navigation fails'}`, async ({ page, context }, info) => {
  const server = await activationRecoveryServer();
  try {
    await controlWorker(page, server.origin);
    if (offline) await context.setOffline(true); else server.blockActivation(true);
    const destination = server.origin + '/activate?from=invitation#token=local-visual-fixture';
    await page.goto(destination);
    await expect(page.getByRole('heading', { name: 'Mari sambungkan kembali', exact: true })).toBeVisible();
    await expect(page).toHaveURL(destination);
    expect(await page.evaluate(() => navigator.onLine)).toBe(!offline);
    if (!offline) expect((await page.request.get(server.origin + '/api/health')).ok()).toBe(true);
    await checkViewport(page);
    await page.screenshot({ path: info.outputPath('navigation-recovery.png'), fullPage: true });
    await context.setOffline(false);
    server.blockActivation(false);
    await page.getByRole('button', { name: 'Coba lagi', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Aktivasi Akun', exact: true })).toBeVisible();
    await expect(page.getByLabel('Nama lengkap', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(destination);
    expect(server.activationRequests()).toBeGreaterThan(0);
  } finally { await context.setOffline(false); await server.close(); }
});

test('CEO invitation survives interrupted navigation, reopening, activation and login in another browser context', async ({ page, browser }, info) => {
  requireLocalSmtp();
  const server = await activationRecoveryServer();
  const recipient = await browser.newContext({ ...info.project.use, baseURL: server.origin });
  try {
    await signInAdmin(page);
    const email = `ceo-recovery-${randomUUID()}@ruangkerja.test`;
    const invitation = await page.request.post('/api/admin/invitations', { data: { email, role: 'ceo', divisionId: null } });
    expect(invitation.status()).toBe(201);
    const link = new URL(await invitationLink(email));
    const destination = server.origin + link.pathname + link.search + link.hash;
    let activation = await recipient.newPage();
    await controlWorker(activation, server.origin);
    server.blockActivation(true);
    await activation.goto(destination);
    await expect(activation.getByRole('heading', { name: 'Mari sambungkan kembali' })).toBeVisible();
    server.blockActivation(false);
    await activation.getByRole('button', { name: 'Coba lagi' }).click();
    await expect(activation.getByRole('heading', { name: 'Aktivasi Akun' })).toBeVisible();
    await activation.reload();
    await activation.close();
    activation = await recipient.newPage();
    await activation.goto(destination); // Opening a link must not consume it.
    const password = randomBytes(24).toString('base64url');
    await activation.getByLabel('Nama lengkap', { exact: true }).fill('CEO Pemulihan QA');
    await activation.getByLabel('Kata sandi', { exact: true }).fill(password);
    await activation.getByLabel('Konfirmasi kata sandi', { exact: true }).fill(password);
    await activation.getByRole('button', { name: 'Aktifkan akun', exact: true }).click();
    await expect(activation.getByRole('heading', { name: 'Akun sudah aktif' })).toBeVisible();
    expect(new URL(activation.url()).hash).toBe('');
    await activation.getByRole('link', { name: 'Masuk', exact: true }).click();
    await submitLogin(activation, email, password);
    await expect(activation.getByRole('heading', { name: 'Dashboard CEO', exact: true })).toBeVisible();
    expect((await activation.request.get(server.origin + '/api/admin/users')).status()).toBe(403);
    await checkViewport(activation);
    const cached = await activation.evaluate(async () => (await Promise.all((await caches.keys()).map(async name =>
      (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)))).flat());
    expect(cached.sort()).toEqual(['/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/inter-latin.woff2', '/pwa/offline.html', '/pwa/recovery.png'].sort());
    const reuse = await activation.request.post(server.origin + '/api/activate', { data: {
      token: new URLSearchParams(link.hash.slice(1)).get('token'), name: 'CEO Pemulihan QA', password,
    } });
    expect(reuse.status()).toBe(400);
  } finally { await recipient.close(); await server.close(); }
});

test('worker upgrade replaces the legacy cache without reloading an edited activation form', async ({ page }) => {
  const server = await activationRecoveryServer();
  try {
    // Minimal old-worker fixture, without retaining the superseded recovery UI.
    server.useWorker(`self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
      self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));`);
    await controlWorker(page, server.origin);
    await page.evaluate(async () => {
      const cache = await caches.open('rk-public-v2');
      await cache.put('/pwa/obsolete-fixture', new Response('old public fixture'));
    });
    const destination = server.origin + '/activate#token=local-upgrade-fixture';
    await page.goto(destination);
    await page.getByLabel('Nama lengkap', { exact: true }).fill('Nama belum dikirim');
    const before = await page.evaluate(() => performance.timeOrigin);
    server.useWorker();
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
    await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(['rk-public-v3']);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(before);
    await expect(page.getByLabel('Nama lengkap', { exact: true })).toHaveValue('Nama belum dikirim');
    await expect(page).toHaveURL(destination);
    // The upgraded worker, not the previous controller, now handles network failure.
    server.blockActivation(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Mari sambungkan kembali' })).toBeVisible();
  } finally { await server.close(); }
});
