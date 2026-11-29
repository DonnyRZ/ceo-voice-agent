import { expect, type Page } from '@playwright/test';
import type { Screen } from './catalog';
import { responseFor } from './data';
import { mockScreen } from './fixture';

export async function screenFixture(page: Page, screen: Screen) {
  const fixture = await mockScreen(page, screen.role);
  await page.route('**/manifest.webmanifest', (route) => route.fulfill({ json: { name: 'Ruang Kerja' } }));
  if (screen.path.startsWith('/onboarding')) {
    const value = responseFor('/api/registration/status', 'ready') as { registration: Record<string, unknown> };
    const step = new URL(screen.path, 'http://localhost').searchParams.get('step') ?? 'device';
    fixture.overrides.set('/api/registration/status', { registration: { ...value.registration, completed: step === 'done', step } });
  }
  if (screen.id === 'registration') fixture.overrides.set('/api/registration/status', { registration: null });
  return fixture;
}

export async function failAsset(page: Page, kind: 'js' | 'css', pattern = /./, permanent = false) {
  let documents = 0;
  let target = '';
  let checks = 0;
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.isNavigationRequest()) documents++;
    if (!request.isNavigationRequest() && url.pathname === '/' && request.headers().accept === 'text/html') checks++;
    const candidate = url.pathname.startsWith('/assets/') && url.pathname.endsWith(`.${kind}`);
    if (!target && candidate && pattern.test(url.pathname)) target = url.pathname;
    const probe = Boolean(request.headers().range);
    if (url.pathname === target && (permanent || (documents === 1 && !probe))) {
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Asset fault fixture' });
    }
    return route.fallback();
  });
  return { documents: () => documents, target: () => target, checks: () => checks };
}

export async function expectRecovered(page: Page, state: Awaited<ReturnType<typeof failAsset>>) {
  await expect.poll(state.documents).toBe(2);
  await expect(page.locator('h1').filter({ hasNotText: 'Mari sambungkan kembali' }).first()).toBeVisible();
  await expect(page.getByText('Unexpected Application Error!', { exact: true })).toHaveCount(0);
  expect(state.target()).toBeTruthy();
  expect(state.checks()).toBeGreaterThanOrEqual(1);
  await page.waitForLoadState('networkidle');
  expect(state.documents()).toBe(2);
}
