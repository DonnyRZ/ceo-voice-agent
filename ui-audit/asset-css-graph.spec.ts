import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { lazyLayouts, lazyScreens } from './asset-catalog';
import { screens } from './catalog';
import { expectRecovered, failAsset, screenFixture } from './asset-fault-fixture';

type Manifest = Record<string, { css?: string[]; imports?: string[]; isEntry?: boolean }>;
function cssGraph(manifest: Manifest, id: string, visited = new Set<string>()): Set<string> {
  if (visited.has(id)) return new Set();
  visited.add(id);
  const item = manifest[id];
  if (!item) throw Error(`Missing audit manifest item: ${id}`);
  return new Set([...(item.css ?? []), ...(item.imports ?? []).flatMap((child) => [...cssGraph(manifest, child, visited)])]);
}

test('every emitted lazy CSS dependency recovers through a real route', async ({ context }, info) => {
  const manifest = JSON.parse(readFileSync('frontend/dist/.vite/manifest.json', 'utf8')) as Manifest;
  const entryCss = new Set(Object.entries(manifest).filter(([, value]) => value.isEntry).flatMap(([id]) => [...cssGraph(manifest, id)]));
  const mapping = new Map<string, string>();
  for (const [screen, module] of [...Object.entries(lazyScreens), ...lazyLayouts]) {
    const id = Object.keys(manifest).find((id) => id.endsWith(`/${module}.tsx`));
    expect(id, `Manifest for ${module}`).toBeTruthy();
    for (const css of cssGraph(manifest, id!)) if (!entryCss.has(css) && !mapping.has(css)) mapping.set(css, screen);
  }
  const emitted = readdirSync('frontend/dist/assets').filter((name) => name.endsWith('.css')).map((name) => `assets/${name}`);
  expect(new Set([...entryCss, ...mapping.keys()])).toEqual(new Set(emitted));
  test.setTimeout(Math.max(60_000, mapping.size * 10_000));
  for (const [asset, id] of mapping) await test.step(`${asset} on ${id}`, async () => {
    const page = await context.newPage();
    try {
      const screen = screens.find((screen) => screen.id === id)!;
      await screenFixture(page, screen);
      const pattern = new RegExp('/' + asset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
      const state = await failAsset(page, 'css', pattern);
      await page.goto(screen.path);
      await expectRecovered(page, state);
      expect(await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.every((link) => Boolean((link as HTMLLinkElement).sheet)))).toBe(true);
    } finally { await page.close(); }
  });
  await info.attach('lazy-css-coverage', { body: JSON.stringify([...mapping]), contentType: 'application/json' });
});
