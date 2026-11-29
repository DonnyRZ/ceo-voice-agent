import { expect, test } from '@playwright/test';
import { screens } from './catalog';
import { expectRecovered, failAsset, screenFixture } from './asset-fault-fixture';

// Every catalogued application page is loaded from a real production build.
// Unlike the visual catalog, the HTML/module/CSS requests are never API mocks.
for (const screen of screens.filter(({ id }) => id !== 'offline')) {
  for (const kind of ['js', 'css'] as const) {
    test(`${screen.id} recovers a transient initial ${kind} failure`, async ({ page }) => {
      const fixture = await screenFixture(page, screen);
      const state = await failAsset(page, kind, /\/index-/);
      await page.goto(screen.path);
      await expectRecovered(page, state);
      expect(fixture.unknown).toEqual([]);
      expect(new URL(page.url()).hash).toBe(new URL(screen.path, 'http://localhost').hash);
    });
  }
}
