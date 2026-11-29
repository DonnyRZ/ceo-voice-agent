import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

function worker(fetch = vi.fn()) {
  const handlers: Record<string, (event: any) => void> = {};
  const match = vi.fn().mockResolvedValue(new Response('anonymous recovery'));
  const addAll = vi.fn().mockResolvedValue(undefined);
  const cacheDelete = vi.fn().mockResolvedValue(true);
  const skipWaiting = vi.fn().mockResolvedValue(undefined);
  const claim = vi.fn().mockResolvedValue(undefined);
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    URL, Response, fetch,
    caches: { match, open: vi.fn().mockResolvedValue({ addAll }),
      keys: vi.fn().mockResolvedValue(['rk-public-v2', 'rk-public-v3', 'unrelated-cache']), delete: cacheDelete },
    self: { location: { origin: 'https://app.test' }, clients: { claim }, skipWaiting,
      addEventListener: (name: string, listener: (event: any) => void) => { handlers[name] = listener; } },
  });
  function navigate(method = 'GET', path = '/activate') {
    const respondWith = vi.fn();
    handlers.fetch({ request: { url: 'https://app.test' + path, method, mode: 'navigate' }, respondWith });
    return respondWith;
  }
  return { handlers, fetch, match, navigate, addAll, cacheDelete, skipWaiting, claim };
}

it('retries one failed safe navigation without downgrading a successful response to recovery', async () => {
  const success = new Response('activation document');
  const state = worker(vi.fn().mockRejectedValueOnce(new TypeError('Network')).mockResolvedValueOnce(success));
  expect(await state.navigate().mock.calls[0][0]).toBe(success);
  expect(state.fetch).toHaveBeenCalledTimes(2);
  expect(state.fetch.mock.calls.every(([, options]) => options.cache === 'no-store')).toBe(true);
  expect(state.match).not.toHaveBeenCalled();
});

it('uses anonymous recovery after exactly two failures and never caches the invitation document', async () => {
  const state = worker(vi.fn().mockRejectedValue(new TypeError('Network')));
  expect(await (await state.navigate().mock.calls[0][0]).text()).toBe('anonymous recovery');
  expect(state.fetch).toHaveBeenCalledTimes(2);
  expect(state.match).toHaveBeenCalledWith('/pwa/offline.html');
  expect(state.addAll).not.toHaveBeenCalled();
});

it('does not intercept API calls, POST navigation, foreign URLs or unlisted assets', () => {
  const state = worker();
  expect(state.navigate('POST').mock.calls).toHaveLength(0);
  expect(state.navigate('GET', '/api/session').mock.calls).toHaveLength(0);
  expect(state.navigate('GET', '/api').mock.calls).toHaveLength(0);
  for (const url of ['https://other.test/activate', 'https://app.test/assets/current.js']) {
    const respondWith = vi.fn();
    state.handlers.fetch({ request: { url, method: 'GET', mode: 'cors' }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  }
  expect(state.fetch).not.toHaveBeenCalled();
});

it('preserves real HTTP errors instead of replaying them', async () => {
  const response = new Response('unavailable', { status: 503 });
  const state = worker(vi.fn().mockResolvedValue(response));
  expect(await state.navigate().mock.calls[0][0]).toBe(response);
  expect(state.fetch).toHaveBeenCalledTimes(1);
});

it('activates an update only after caching the complete public recovery screen, cleaning only obsolete app caches', async () => {
  const state = worker();
  let install: Promise<unknown> = Promise.resolve();
  state.handlers.install({ waitUntil(value: Promise<unknown>) { install = value; } });
  expect(state.skipWaiting).not.toHaveBeenCalled();
  await install;
  expect(state.addAll).toHaveBeenCalledWith([
    '/pwa/icon-192.png', '/pwa/icon-512.png', '/pwa/offline.html', '/pwa/inter-latin.woff2', '/pwa/recovery.png',
  ]);
  expect(state.skipWaiting).toHaveBeenCalledOnce();
  let activate: Promise<unknown> = Promise.resolve();
  state.handlers.activate({ waitUntil(value: Promise<unknown>) { activate = value; } });
  await activate;
  expect(state.cacheDelete).toHaveBeenCalledExactlyOnceWith('rk-public-v2');
  expect(state.claim).toHaveBeenCalledOnce();
});

it('keeps the existing worker when recovery assets cannot be precached', async () => {
  const state = worker();
  state.addAll.mockRejectedValueOnce(new Error('Network'));
  let install: Promise<unknown> = Promise.resolve();
  state.handlers.install({ waitUntil(value: Promise<unknown>) { install = value; } });
  await expect(install).rejects.toThrow('Network');
  expect(state.skipWaiting).not.toHaveBeenCalled();
});
