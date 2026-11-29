import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { registerDeletionMember } from './account-deletion-fixture';
import { signInAdmin, checkViewport } from './session';

test.use({ serviceWorkers: 'block' });
test('nama anggota dan perubahan Superadmin tersimpan melalui UI', async ({ page, browser }, info) => {
  test.setTimeout(90_000);
  const email = 'nama-' + randomUUID().slice(0, 12) + '@egiresources.com';
  const password = randomBytes(24).toString('base64url');
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: page.viewportSize() ?? undefined, serviceWorkers: 'block' });
  try {
    const member = await context.newPage();
    const { user } = await registerDeletionMember(member, email, password, 'Nama Awal QA');
    await member.goto('/account');
    const name = member.getByLabel('Nama lengkap', { exact: true });
    const save = member.getByRole('button', { name: 'Simpan nama', exact: true });
    await expect(save).toBeDisabled();
    await expect(member.getByRole('textbox')).toHaveCount(1);
    await expect(member.getByRole('combobox')).toHaveCount(0);
    await name.fill(' ');
    await save.click();
    await expect(member.getByRole('alert')).toContainText('Masukkan nama lengkap.');
    await name.fill('Nama Anggota Baru');
    await member.route('**/api/account/profile', route => route.fulfill({ status: 503, json: { message: 'Gangguan simpan uji.' } }));
    await save.click();
    await expect(member.getByRole('alert')).toContainText('Gangguan simpan uji.');
    await expect(member.getByRole('heading', { name: 'Nama Awal QA', exact: true })).toBeVisible();
    await member.unroute('**/api/account/profile');
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await member.route('**/api/account/profile', async route => { await gate; await route.continue(); }, { times: 1 });
    await save.click();
    try {
      await expect(save).toBeDisabled();
      await expect(member.locator('.account-name-form .ui-spinner')).toBeVisible();
    } finally { release(); }
    await expect(member.getByRole('status')).toContainText('Nama berhasil diperbarui.');
    await expect(member.getByRole('heading', { name: 'Nama Anggota Baru', exact: true })).toBeVisible();
    await member.reload();
    await expect(name).toHaveValue('Nama Anggota Baru');
    await checkViewport(member);
    await member.screenshot({ path: info.outputPath('member-edit-name.png'), fullPage: true });

    await signInAdmin(page);
    await page.goto('/admin/users/' + user.id);
    await page.getByLabel('Nama lengkap', { exact: true }).fill('Nama Diubah Admin');
    await page.getByRole('button', { name: 'Simpan perubahan', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Nama Diubah Admin');
    await dialog.getByRole('button', { name: 'Batal', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Nama Anggota Baru', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Simpan perubahan', exact: true }).click();
    await dialog.getByRole('button', { name: 'Konfirmasi perubahan', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Nama Diubah Admin', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Nama lengkap', { exact: true })).toHaveValue('Nama Diubah Admin');
    await checkViewport(page);
    await page.screenshot({ path: info.outputPath('admin-edit-name.png'), fullPage: true });
    await member.reload();
    await expect(member.getByRole('heading', { name: 'Nama Diubah Admin', exact: true })).toBeVisible();
    const current = (await (await member.request.get('/api/session')).json()).user;
    expect(current).toMatchObject({ id: user.id, name: 'Nama Diubah Admin', email, role: user.role, divisionId: user.divisionId });
  } finally { await context.close(); }
});
