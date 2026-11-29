import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { registerDeletionMember } from './account-deletion-fixture';
import { signInAdmin, checkViewport } from './session';
import { submitLogin } from '../session';

test.use({ serviceWorkers: 'block' });
test('kelola domain hingga hapus tanpa mencabut akses akun lama', async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  await signInAdmin(page);
  await page.getByRole('link', { name: 'Akun', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Akun', exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('akun-pengaturan.png'), fullPage: true });
  await page.getByRole('link', { name: /^Registrasi Kelola domain/ }).click();
  await expect(page.getByRole('heading', { name: 'Registrasi', exact: true })).toBeVisible();
  const field = page.getByLabel('Domain email', { exact: true });
  const add = page.getByRole('button', { name: 'Tambah domain', exact: true });
  await field.fill('https://invalid.test');
  await add.click();
  await expect(page.getByRole('alert')).toContainText('Masukkan domain yang valid');
  await field.fill('EGIRESOURCES.COM');
  await add.click();
  await expect(page.getByRole('alert')).toContainText('Domain sudah diizinkan.');
  const domain = 'perusahaan-' + randomUUID().slice(0, 12) + '.test';
  await field.fill(domain);
  const endpoint = '**/api/admin/registration/domains';
  await page.route(endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    return route.fulfill({ status: 503, json: { message: 'Gangguan simpan uji.' } });
  });
  await add.click();
  await expect(page.getByRole('alert')).toContainText('Gangguan simpan uji.');
  await expect(page.locator('.domain-list')).not.toContainText(domain);
  await page.unroute(endpoint);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(endpoint, async route => { await gate; await route.continue(); }, { times: 1 });
  await add.click();
  try {
    await expect(add).toBeDisabled();
    await expect(page.locator('.domain-add-grid .ui-spinner')).toBeVisible();
  } finally { release(); }
  await expect(page.getByRole('status')).toHaveText('Domain berhasil ditambahkan.');
  await expect(page.locator('.domain-list')).toContainText(domain);
  await page.reload();
  await expect(page.locator('.domain-list')).toContainText(domain);
  await checkViewport(page);
  await page.screenshot({ path: info.outputPath('registrasi-domain.png'), fullPage: true });
  if (info.project.name === 'mobile') await page.locator('.admin-back').click();
  else await page.locator('.admin-crumbs').getByRole('link', { name: 'Akun', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Akun', exact: true })).toBeVisible();

  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: page.viewportSize() ?? undefined, serviceWorkers: 'block' });
  try {
    const member = await context.newPage();
    const email = 'anggota@' + domain;
    const password = randomBytes(24).toString('base64url');
    const { user } = await registerDeletionMember(member, email, password, 'Anggota Domain QA');
    expect(user).toMatchObject({ email, role: 'member' });
    expect((await member.request.get('/api/admin/registration/domains')).status()).toBe(403);
    const entry = await page.request.get('/api/admin/users/' + user.id);
    expect((await entry.json()).email).toBe(email);
    await page.goto('/admin/registration');
    const remove = page.getByRole('button', { name: 'Hapus domain ' + domain, exact: true });
    await remove.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(domain);
    await expect(dialog).toContainText('Akun yang sudah ada tetap dapat digunakan.');
    await dialog.getByRole('button', { name: 'Batal', exact: true }).click();
    await expect(remove).toBeVisible();
    const deletion = '**/api/admin/registration/domains/' + domain;
    await page.route(deletion, route => route.fulfill({ status: 503, json: { message: 'Gangguan hapus uji.' } }));
    await remove.click();
    await dialog.getByRole('button', { name: 'Hapus domain', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('Gangguan hapus uji.');
    await expect(remove).toBeVisible();
    await page.unroute(deletion);
    let finish!: () => void;
    const pending = new Promise<void>(resolve => { finish = resolve; });
    await page.route(deletion, async route => { await pending; await route.continue(); }, { times: 1 });
    await remove.click();
    await page.screenshot({ path: info.outputPath('hapus-domain-konfirmasi.png'), fullPage: true });
    await dialog.getByRole('button', { name: 'Hapus domain', exact: true }).click();
    try {
      await expect(dialog.getByRole('button', { name: 'Memproses', exact: true })).toBeDisabled();
      await expect(dialog.locator('.ui-spinner')).toBeVisible();
    } finally { finish(); }
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status')).toHaveText('Domain berhasil dihapus.');
    await expect(remove).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.domain-list')).not.toContainText(domain);
    expect((await member.request.get('/api/session')).status()).toBe(200);
    const blocked = await member.request.post('/api/registration', { data: {
      email: 'baru@' + domain, password, name: 'Tidak boleh baru', divisionId: user.divisionId, originDevice: 'desktop',
    } });
    expect(blocked.status()).toBe(400);
    expect((await blocked.json()).fields.email).toBe('Domain email belum diizinkan.');
    await member.goto('/account');
    await member.getByRole('button', { name: 'Keluar', exact: true }).click();
    await expect(member).toHaveURL(/\/login$/);
    await submitLogin(member, email, password);
    await expect(member.getByRole('heading', { name: 'Anggota Domain QA', exact: true })).toBeVisible();
    expect((await (await member.request.get('/api/session')).json()).user.id).toBe(user.id);
  } finally { await context.close(); }
});
