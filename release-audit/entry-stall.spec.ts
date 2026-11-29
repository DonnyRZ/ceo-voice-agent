import { expect, test } from '@playwright/test';
import { releaseServer } from '../ui-audit/release-server';

for (const kind of ['js', 'css'] as const) test(`initial ${kind} request never completes: HTML stays usable`, async ({ page }) => {
  const server = await releaseServer();
  server.stallEntry(kind);
  await page.addInitScript(() => {
    const original = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      original(handler, delay === 15_000 ? 1500 : delay, ...args)) as typeof window.setTimeout;
  });
  let documents = 0;
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++;
  });
  try {
    await page.goto(server.origin + '/superadmin', { waitUntil: 'commit' });
    await expect(page.getByText('Memuat Ruang Kerja', { exact: true })).toBeVisible();
    expect(await page.locator('.rk-recovery-spinner').evaluate((element) => getComputedStyle(element).animationName)).not.toBe('none');
    await expect(page.getByRole('heading', { name: 'Mari sambungkan kembali' })).toBeVisible();
    expect(documents).toBe(2);
    server.resumeEntry();
    const retry = page.getByRole('button', { name: 'Coba lagi', exact: true });
    await expect(retry).toBeVisible();
    const box = await retry.boundingBox();
    expect(box).not.toBeNull();
    // WebKit may defer rAF while an initial module is intentionally stalled.
    // Send real pointer input without Playwright's rAF-based stability wait.
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
    expect(documents).toBe(3);
    expect(server.writes).toEqual([]);
  } finally { await server.close(); }
});

test('a partially received stylesheet cannot mount an unstyled application', async ({ page }) => {
  const server = await releaseServer();
  server.pauseStyles();
  try {
    await page.goto(server.origin + '/superadmin', { waitUntil: 'commit' });
    // WebKit can defer entry execution until styles finish. Observe the HTTP
    // response instead: every engine must keep the static shell usable here.
    await expect.poll(() => server.pendingStyles()).toBe(1);
    await expect(page.getByText('Memuat Ruang Kerja', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Masuk Superadmin', exact: true })).toHaveCount(0);
    server.resumeStyles();
    await expect(page.getByRole('heading', { name: 'Masuk Superadmin', exact: true })).toBeVisible();
    expect(await page.locator('link[data-rk-entry-style]').evaluateAll((links) =>
      links.every((link) => (link as HTMLLinkElement).dataset.rkStyleReady === '1'))).toBe(true);
    expect(server.writes).toEqual([]);
  } finally { await server.close(); }
});
