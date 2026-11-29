import { expect, test } from '@playwright/test';
import { screens } from '../ui-audit/catalog';
import { screenFixture } from '../ui-audit/asset-fault-fixture';
import { releaseServer } from '../ui-audit/release-server';
import { inspectLayout } from '../ui-audit/layout-integrity';

for (const screen of screens) {
  test(`${screen.id} opens in the browser engine without framework errors`, async ({ page }, info) => {
    const server = await releaseServer(screen.role);
    try {
      const fixture = await screenFixture(page, screen);
      await page.goto(new URL(screen.path, server.origin).href);
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('[data-rk-recovery]')).toHaveCount(screen.id === 'offline' ? 1 : 0);
      await expect(page.getByText('Unexpected Application Error!', { exact: true })).toHaveCount(0);
      if (screen.id !== 'offline') expect(await page.locator('link[data-rk-entry-style]').evaluateAll((links) =>
        links.length > 0 && links.every((link) => (link as HTMLLinkElement).dataset.rkStyleReady === '1'))).toBe(true);
      expect(fixture.unknown).toEqual([]);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      if (screen.id !== 'offline') {
        expect(server.requests).not.toContain('GET /pwa/recovery.png');
        expect(server.requests).not.toContain('GET /pwa/inter-latin.woff2');
      }
      expect(await page.evaluate(inspectLayout)).toEqual([]);
      await page.screenshot({ path: info.outputPath(`${screen.id}.png`), fullPage: true });
    } finally { await server.close(); }
  });
}
