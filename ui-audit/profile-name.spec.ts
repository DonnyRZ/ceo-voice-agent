import { expect, test } from '@playwright/test';
import { mockScreen } from './fixture';
import { inspectLayout } from './layout-integrity';
import { inspectContentSpacing } from './content-spacing';

for (const [role, path] of [['member', '/account'], ['superadmin', '/admin/users/member-1']] as const) {
  test(`${role}__edit-name-responsive`, async ({ page }, info) => {
    await mockScreen(page, role);
    await page.goto(path);
    await expect(page.getByLabel('Nama lengkap', { exact: true })).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map(image => image.decode()));
    });
    const sizes = info.project.name === 'mobile'
      ? [[300, 640, 1], [320, 640, 1.5], [390, 844, 1], [767, 600, 1]]
      : [[768, 900, 1], [1440, 900, 1]];
    for (const [width, height, scale] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async scale => {
        document.documentElement.style.fontSize = `${16 * scale}px`;
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        await new Promise(requestAnimationFrame);
      }, scale);
      expect([...await page.evaluate(inspectLayout), ...await page.evaluate(inspectContentSpacing)], `${width}px, text ${scale}`).toEqual([]);
      const input = await page.getByLabel('Nama lengkap', { exact: true }).boundingBox();
      expect(input?.height).toBeGreaterThanOrEqual(48 * scale);
      if ([300, 390, 1440].includes(width)) {
        await page.evaluate(async () => {
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
          await new Promise(requestAnimationFrame);
        });
        await page.screenshot({ path: info.outputPath(`${role}-${width}.png`), fullPage: true });
      }
    }
  });
}
