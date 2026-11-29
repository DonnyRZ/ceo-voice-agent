import { expect, test } from '@playwright/test';
import { mockScreen } from './fixture';
import { capture } from './capture';
import { mutation } from './mutations';
import { inspectLayout } from './layout-integrity';
import { inspectContentSpacing } from './content-spacing';

for (const path of ['/admin/account', '/admin/registration']) test(`registration-domains__responsive-${path.split('/').at(-1)}`, async ({ page }, info) => {
  await mockScreen(page, 'superadmin');
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (path.endsWith('registration')) await expect(page.locator('.domain-list')).toContainText('egiresources.com');
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(image => image.decode())); });
  const sizes = info.project.name === 'mobile' ? [[300, 640, 1], [320, 640, 1.5], [390, 844, 1], [767, 600, 1]] : [[768, 900, 1], [1440, 900, 1]];
  for (const [width, height, scale] of sizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async scale => {
      document.documentElement.style.fontSize = `${16 * scale}px`;
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      await new Promise(requestAnimationFrame);
    }, scale);
    expect([...await page.evaluate(inspectLayout), ...await page.evaluate(inspectContentSpacing)], `${width}px text ${scale}`).toEqual([]);
    if ([300, 390, 1440].includes(width)) await page.screenshot({ path: info.outputPath(`${width}.png`), fullPage: true });
  }
});

for (const result of ['error', 'success']) test(`registration-domains__add-${result}`, async ({ page }, info) => {
  const fixture = await mockScreen(page, 'superadmin');
  const write = await mutation(page, '/api/admin/registration/domains');
  await page.goto('/admin/account');
  await page.getByRole('link', { name: /^Registrasi Kelola domain/ }).click();
  await expect(page.getByRole('heading', { name: 'Registrasi', exact: true })).toBeVisible();
  await page.getByLabel('Domain email', { exact: true }).fill('perusahaan.test');
  write.set(0);
  const add = page.getByRole('button', { name: 'Tambah domain', exact: true });
  await add.click();
  await expect(add).toBeDisabled();
  await expect(page.locator('.domain-add-grid .ui-spinner')).toBeVisible();
  await capture(page, info, `registration-domains-${result}-busy`);
  if (result === 'success') fixture.overrides.set('/api/admin/registration/domains', { domains: ['egiresources.com', 'perusahaan.test'] });
  await write.release(result === 'success' ? 201 : 409, result === 'success' ? { domain: 'perusahaan.test' } : { message: 'Domain sudah diizinkan.', fields: { domain: 'Domain sudah diizinkan.' } });
  if (result === 'success') await expect(page.getByRole('status')).toHaveText('Domain berhasil ditambahkan.');
  else await expect(page.getByRole('alert')).toContainText('Domain sudah diizinkan.');
  await capture(page, info, `registration-domains-${result}-result`);
});

for (const result of ['error', 'success']) test(`registration-domains__delete-${result}`, async ({ page }, info) => {
  const fixture = await mockScreen(page, 'superadmin');
  fixture.overrides.set('/api/admin/registration/domains', { domains: ['egiresources.com', 'perusahaan.test'] });
  const write = await mutation(page, '/api/admin/registration/domains/perusahaan.test');
  await page.goto('/admin/registration');
  const remove = page.getByRole('button', { name: 'Hapus domain perusahaan.test', exact: true });
  await remove.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await capture(page, info, 'domain-delete-confirm');
  const sizes = info.project.name === 'mobile' ? [[300, 640, 1], [320, 640, 1.5], [390, 844, 1]] : [[1440, 900, 1]];
  for (const [width, height, scale] of sizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate(scale => { document.documentElement.style.fontSize = `${16 * scale}px`; }, scale);
    expect(await page.evaluate(inspectLayout), `${width}px text ${scale}`).toEqual([]);
    const left = await dialog.getByRole('button', { name: 'Batal', exact: true }).boundingBox();
    const right = await dialog.getByRole('button', { name: 'Hapus domain', exact: true }).boundingBox();
    expect(Math.abs(left!.y - right!.y)).toBeLessThan(1);
    expect(Math.abs(left!.width - right!.width)).toBeLessThan(1);
    expect(right!.x - left!.x - left!.width).toBeCloseTo(12, 0);
  }
  await dialog.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(remove).toBeVisible();
  await remove.click();
  write.set(0);
  await dialog.getByRole('button', { name: 'Hapus domain', exact: true }).click();
  await expect(dialog.locator('.ui-spinner')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Memproses', exact: true })).toBeDisabled();
  await capture(page, info, `domain-delete-${result}-busy`);
  if (result === 'success') fixture.overrides.set('/api/admin/registration/domains', { domains: ['egiresources.com'] });
  await write.release(result === 'success' ? 204 : 503, result === 'success' ? undefined : { message: 'Domain belum dapat dihapus.' });
  await expect(dialog).toBeHidden();
  if (result === 'success') await expect(remove).toHaveCount(0);
  else await expect(page.getByRole('alert')).toContainText('Domain belum dapat dihapus.');
  await capture(page, info, `domain-delete-${result}-result`);
});
