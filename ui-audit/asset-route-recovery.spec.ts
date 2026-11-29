import { expect, test } from '@playwright/test';
import { screens } from './catalog';
import { capture } from './capture';
import { expectRecovered, failAsset, screenFixture } from './asset-fault-fixture';
import { lazyLayouts, lazyScreens } from './asset-catalog';

// Target each lazy leaf, rather than only failing its common layout bundle.
for (const [id, chunk] of Object.entries(lazyScreens)) {
  test(`${id} recovers its lazy route module`, async ({ page }) => {
    const screen = screens.find((screen) => screen.id === id)!;
    const fixture = await screenFixture(page, screen);
    const state = await failAsset(page, 'js', new RegExp(`/${chunk}-`));
    await page.goto(screen.path);
    await expectRecovered(page, state);
    expect(fixture.unknown).toEqual([]);
  });
}

for (const [id, chunk] of lazyLayouts) {
  test(`${chunk} layout recovers its own CSS and module graph`, async ({ page }) => {
    await screenFixture(page, screens.find((screen) => screen.id === id)!);
    const state = await failAsset(page, 'css', new RegExp(`/${chunk}-`));
    await page.goto(id === 'admin-dashboard' ? '/admin' : '/ceo');
    await expectRecovered(page, state);
  });
}

for (const kind of ['js', 'css'] as const) {
  test(`persistent initial ${kind} failure remains usable without React or entry CSS`, async ({ page }, info) => {
    const screen = screens.find(({ id }) => id === 'superadmin-login')!;
    await screenFixture(page, screen);
    const state = await failAsset(page, kind, /\/index-/, true);
    await page.goto(screen.path);
    await expect(page.getByRole('heading', { name: 'Mari sambungkan kembali' })).toBeVisible();
    await capture(page, info, `entry-${kind}-recovery`);
    expect(state.documents()).toBe(1);
    await expect(page.getByRole('button', { name: 'Coba lagi', exact: true })).toBeVisible();
  });
}
