import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { identity, responseFor, type Role } from './data';

/** Real HTTP/cache semantics: no page.route interception in release tests. */
export async function releaseServer(role: Role = 'public') {
  const parent = resolve('test-results/release-fixtures');
  if (!process.env.RK_RELEASE_AUDIT_DIR) throw Error('Missing release-audit fixture directory');
  const fixtures = resolve(process.env.RK_RELEASE_AUDIT_DIR);
  if (!fixtures.startsWith(parent + sep)) throw Error('Invalid fixture root');
  let release = 'A';
  let stalled: 'js' | 'css' | null = null;
  let stalledModule: string | null = null;
  let partialStyles = false;
  const pendingStyles: (() => void)[] = [];
  const writes: string[] = [];
  const requests: string[] = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url!, 'http://localhost');
    requests.push(`${request.method} ${url.pathname}`);
    response.setHeader('Cache-Control', 'no-store');
    if (url.pathname.startsWith('/api/')) {
      response.setHeader('Content-Type', 'application/json');
      if (request.method !== 'GET') writes.push(url.pathname);
      if (url.pathname.endsWith('/sign-in/email')) {
        response.setHeader('Set-Cookie', 'audit-session=superadmin; HttpOnly; SameSite=Lax; Path=/');
        response.end('{}'); return;
      }
      if (url.pathname === '/api/session') {
        const signedIn = role !== 'public' || request.headers.cookie?.includes('audit-session=superadmin');
        response.statusCode = signedIn ? 200 : 401;
        response.end(JSON.stringify(signedIn ? { user: identity(role === 'public' ? 'superadmin' : role) } : {})); return;
      }
      try { response.end(JSON.stringify(responseFor(url.pathname, 'ready'))); }
      catch { response.statusCode = 404; response.end('{}'); }
      return;
    }
    const root = resolve(fixtures, release);
    const path = url.pathname.startsWith('/assets/') || extname(url.pathname)
      ? resolve(root, '.' + decodeURIComponent(url.pathname)) : resolve(root, 'index.html');
    if (!path.startsWith(root + sep)) { response.statusCode = 404; response.end(); return; }
    try {
      if (stalled && new RegExp(`/assets/index-[^/]+\\.${stalled}$`).test(url.pathname) && !request.headers.range) return;
      if (stalledModule && url.pathname.startsWith(`/assets/${stalledModule}-`) && url.pathname.endsWith('.js') && !request.headers.range) return;
      const body = await readFile(path);
      const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
      response.setHeader('Content-Type', mime[extname(path)] ?? 'application/octet-stream');
      response.setHeader('Cache-Control', url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      if (partialStyles && /\/assets\/index-[^/]+\.css$/.test(url.pathname) && !request.headers.range) {
        response.write(body.subarray(0, 100));
        pendingStyles.push(() => response.end(body.subarray(100)));
        return;
      }
      response.end(body);
    } catch { response.statusCode = 404; response.end('Removed old release asset'); }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing test address');
  return {
    origin: `http://127.0.0.1:${address.port}`, writes, requests,
    publish() { release = 'B'; },
    stallEntry(kind: 'js' | 'css' = 'js') { stalled = kind; },
    resumeEntry() { stalled = null; },
    stallModule(name: string) { stalledModule = name; },
    resumeModule() { stalledModule = null; },
    pauseStyles() { partialStyles = true; },
    pendingStyles() { return pendingStyles.length; },
    resumeStyles() { partialStyles = false; pendingStyles.splice(0).forEach((finish) => finish()); },
    async close() {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeAllConnections();
      await closed;
    },
  };
}
