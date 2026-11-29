import { expect, test } from '@playwright/test';
import { mockScreen } from './fixture';
import { identity, user, type Role } from './data';
import { capture } from './capture';
import { inspectContentSpacing } from './content-spacing';
import { inspectLayout } from './layout-integrity';

for (const [role, path] of [['member', '/'], ['superadmin', '/admin/users/invite'], ['ceo', '/ceo']] as const) {
  test(`${role}__readable-layout-with-enlarged-text-near-desktop-boundary`, async ({ page }) => {
    await mockScreen(page, role);
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.setViewportSize({ width: 800, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
    await expect(page.locator('.division-sidebar,.ceo-sidebar')).toBeHidden();
    await expect(page.locator('.mobile-navigation,.ceo-bottom-nav')).toBeVisible();
    expect([...await page.evaluate(inspectLayout), ...await page.evaluate(inspectContentSpacing)]).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  });
}

const emails = ['anggota@egiresources.com', 'nama.belakang@egiresources.com', 'anggota.operasional@engineering.egiresources.com'];
test('shortcut guard rejects an icon separated from its action row', async ({ page }) => {
  await mockScreen(page, 'member', 'empty');
  await page.goto('/');
  await page.setViewportSize({ width: 360, height: 844 });
  await expect(page.locator('.dashboard-open')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(inspectContentSpacing)).toEqual([]);
  await page.locator('.dashboard-open').evaluate(el => { (el as HTMLElement).style.flexWrap = 'wrap'; });
  expect((await page.evaluate(inspectContentSpacing)).some(issue => issue.kind === 'wrapped-dashboard-shortcut')).toBe(true);
});

for (const role of ['member', 'superadmin', 'ceo'] as Role[]) for (const [index, email] of emails.entries()) {
  test(`${role}__account-address-${index}`, async ({ page }, info) => {
    const fixture = await mockScreen(page, role);
    fixture.overrides.set('/api/session', { ...identity(role), name: 'Anggota Operasional', email });
    await page.goto(role === 'member' ? '/account' : role === 'ceo' ? '/ceo/account' : '/admin/account');
    await expect(page.getByText(email, { exact: true })).toBeVisible();
    expect(await page.locator('.account-email,.ceo-account-email').textContent()).toBe(email);
    await capture(page, info, `${role}__account-address-${index}`);
  });
}

test('summary guard rejects displaced numbers and badges at card edges', async ({ page }) => {
  await mockScreen(page, 'member', 'empty');
  await page.goto('/');
  await expect(page.locator('.dashboard-stat strong').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.setViewportSize({ width: 360, height: 844 });
  expect(await page.evaluate(inspectContentSpacing)).toEqual([]);
  await page.locator('.dashboard-stat:nth-child(2) strong').evaluate(el => { (el as HTMLElement).style.transform = 'translateY(-10px)'; });
  expect((await page.evaluate(inspectContentSpacing)).some(issue => issue.kind === 'misaligned-summary-values')).toBe(true);
  await page.locator('.dashboard-stat:nth-child(2) strong').evaluate(el => { (el as HTMLElement).style.transform = ''; });
  await page.locator('.dashboard-stats').evaluate(el => {
    const box = el.getBoundingClientRect(), label = el.querySelector('.dashboard-stat span')!.getBoundingClientRect();
    (el as HTMLElement).style.paddingBottom = '0';
    (el as HTMLElement).style.minHeight = '0';
    (el as HTMLElement).style.height = `${label.bottom - box.top}px`;
  });
  expect((await page.evaluate(inspectContentSpacing)).some(issue => issue.kind === 'summary-edge-spacing')).toBe(true);
});

test('email guard rejects cramped identity columns and orphaned fragments', async ({ page }) => {
  const fixture = await mockScreen(page, 'member');
  const email = 'nama.belakang@egiresources.com';
  fixture.overrides.set('/api/session', { ...identity('member'), email });
  await page.goto('/account');
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(inspectContentSpacing)).toEqual([]);
  await page.locator('.account-email').evaluate(el => { (el as HTMLElement).style.width = '100px'; });
  expect((await page.evaluate(inspectContentSpacing)).some(issue => issue.kind === 'constrained-account-email')).toBe(true);
  await page.locator('.account-email > span').evaluate(el => {
    el.replaceChildren(document.createTextNode(el.textContent ?? ''));
    (el as HTMLElement).style.whiteSpace = 'nowrap';
    const range = document.createRange(); range.selectNodeContents(el);
    const width = range.getBoundingClientRect().width;
    (el as HTMLElement).style.whiteSpace = 'normal';
    (el as HTMLElement).style.width = `${width - 4}px`;
    (el as HTMLElement).style.flex = 'none';
    (el as HTMLElement).style.textWrap = 'wrap';
  });
  expect((await page.evaluate(inspectContentSpacing)).some(issue => issue.kind === 'orphaned-email-fragment')).toBe(true);
});

test('mobile overflow cannot hide behind an expanded browser innerWidth', async ({ page }) => {
  await mockScreen(page, 'member');
  await page.goto('/account');
  await expect(page.locator('h1')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 844 });
  await page.locator('body').evaluate(el => { el.style.width = '420px'; });
  const sizes = await page.evaluate(() => ({ content: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth }));
  expect(sizes.content).toBeGreaterThan(sizes.viewport);
  const { inspectLayout } = await import('./layout-integrity');
  expect((await page.evaluate(inspectLayout)).some(issue => issue.kind === 'document-overflow')).toBe(true);
});


test('invitation confirmation keeps a long corporate address readable', async ({ page }, info) => {
  const fixture = await mockScreen(page, 'superadmin');
  const email = 'anggota.operasional@egiresources.com';
  fixture.overrides.set('/api/admin/users/member-1', { ...user, kind: 'invitation', status: 'pending', name: null, email });
  await page.goto('/admin/users/member-1');
  await page.getByRole('button', { name: 'Cabut akses', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(`Cabut akses ${email}?`);
  await capture(page, info, 'admin-invitation__corporate-address-dialog');
});
