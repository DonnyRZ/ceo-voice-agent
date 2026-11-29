import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { expect, it } from 'vitest';
import { registerFrontend } from '../http/frontend.js';

it('revalidates root and deep-link documents while missing chunks remain real 404s', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rk-frontend-cache-'));
  const app = Fastify();
  try {
    await mkdir(join(root, 'assets'));
    await writeFile(join(root, 'index.html'), '<!doctype html><div id="root"></div>');
    await writeFile(join(root, 'sw.js'), '/* current worker */');
    await writeFile(join(root, 'assets', 'current.css'), 'body{color:black}');
    await registerFrontend(app, true, root);
    for (const url of ['/', '/index.html', '/superadmin', '/admin?period=2026-11']) {
      const head = await app.inject({ method: 'HEAD', url });
      expect(head.statusCode, `HEAD ${url}`).toBe(200);
      expect(head.headers['cache-control']).toBe('no-cache');
      expect(head.body).toBe('');
      const response = await app.inject({ url });
      expect(response.statusCode, url).toBe(200);
      expect(response.headers['cache-control'], url).toBe('no-cache');
      expect(response.body).toContain('<!doctype html>');
    }
    const css = await app.inject({ url: '/assets/current.css' });
    expect(css.statusCode).toBe(200);
    expect(css.headers['content-type']).toContain('text/css');
    for (const method of ['GET', 'HEAD'] as const) {
      const worker = await app.inject({ method, url: '/sw.js' });
      expect(worker.statusCode).toBe(200);
      expect(worker.headers['cache-control']).toBe('no-cache');
    }
    for (const url of ['/assets/old.css', '/assets/old.js', '/assets/missing', '/assets/old.js/dependency', '/api/missing']) {
      const response = await app.inject({ url });
      expect(response.statusCode, url).toBe(404);
      expect(response.body).not.toContain('<!doctype html>');
    }
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

it('keeps frontend routes unavailable on an API-only server', async () => {
  const app = Fastify();
  try {
    await registerFrontend(app, false);
    expect((await app.inject({ url: '/admin' })).statusCode).toBe(404);
  } finally { await app.close(); }
});
