import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });
const reply = (body: string, status = 200, mime = 'application/json') =>
  new Response(body, { status, headers: { 'Content-Type': mime } });

describe('API transport failure isolation', () => {
  it('never retries a failed write or exposes browser transport details', async () => {
    const fetcher = vi.fn().mockRejectedValue(new TypeError('private transport details'));
    vi.stubGlobal('fetch', fetcher);
    await expect(api('/api/tasks', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      status: 0, message: 'Server belum dapat dihubungi. Coba lagi.',
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['<html>proxy failure</html>', '{"unfinished":'])('normalizes malformed JSON: %s', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(body)));
    await expect(api('/api/session')).rejects.toMatchObject({ status: 502, message: 'Respons server tidak dapat dibaca.' });
  });

  it('rejects an HTML success response instead of treating it as application data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply('<html></html>', 200, 'text/html')));
    await expect(api('/api/projects')).rejects.toBeInstanceOf(ApiError);
  });

  it('preserves server validation errors and does not repeat the request', async () => {
    const fetcher = vi.fn().mockResolvedValue(reply(JSON.stringify({ message: 'Periksa isian.', fields: { name: 'Wajib diisi.' } }), 422));
    vi.stubGlobal('fetch', fetcher);
    await expect(api('/api/projects', { method: 'POST', body: '{}' })).rejects.toMatchObject({
      status: 422, fields: { name: 'Wajib diisi.' },
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('finishes a hanging request with an actionable error after the deadline', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_path, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    })));
    const assertion = expect(api('/api/session')).rejects.toMatchObject({
      status: 0, message: 'Server belum merespons. Coba lagi.',
    });
    await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });

  it('preserves explicit query cancellation', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn((_path, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    })));
    const pending = api('/api/tasks', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it.each(['cancel', 'deadline'])('handles %s while the response body is still arriving', async (mode) => {
    vi.useFakeTimers();
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn(async (_path, { signal }) => new Response(new ReadableStream({
      start(stream) {
        stream.enqueue(new TextEncoder().encode('{"unfinished":'));
        signal.addEventListener('abort', () => stream.error(signal.reason), { once: true });
      },
    }), { headers: { 'Content-Type': 'application/json' } })));
    const assertion = expect(api('/api/tasks', { signal: controller.signal })).rejects.toMatchObject(
      mode === 'cancel' ? { name: 'AbortError' } : { status: 0, message: 'Server belum merespons. Coba lagi.' },
    );
    await vi.advanceTimersByTimeAsync(0);
    if (mode === 'cancel') controller.abort();
    else await vi.advanceTimersByTimeAsync(30_000);
    await assertion;
  });
});
