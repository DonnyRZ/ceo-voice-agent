import { createServer, request as proxyRequest } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

/** Isolated HTTP faults; no stage requests, real inboxes, or user tokens. */
export async function activationRecoveryServer() {
  const root = resolve('frontend/dist');
  const upstream = new URL(process.env.E2E_BASE_URL ?? 'http://localhost:5173');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(upstream.hostname)) throw Error('Local test server required');
  let blocked = false;
  let activationRequests = 0;
  let workerSource: string | undefined;
  const server = createServer(async (request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    response.setHeader('Cache-Control', 'no-store');
    if (path === '/sw.js' && workerSource !== undefined) {
      response.setHeader('Content-Type', 'text/javascript');
      response.end(workerSource);
      return;
    }
    if (path === '/activate') {
      activationRequests++;
      if (blocked) { request.socket.destroy(); return; }
    }
    if (path.startsWith('/api/')) {
      const outgoing = proxyRequest(new URL(request.url!, upstream), {
        method: request.method,
        headers: { ...request.headers, host: upstream.host, origin: upstream.origin },
      }, incoming => {
        response.writeHead(incoming.statusCode ?? 502, incoming.headers);
        incoming.pipe(response);
      });
      outgoing.on('error', () => { response.statusCode = 502; response.end(); });
      request.pipe(outgoing);
      return;
    }
    if (path === '/sw-setup') {
      response.setHeader('Content-Type', 'text/html');
      response.end('<!doctype html><html lang="id"><title>Local worker fixture</title><body></body></html>');
      return;
    }
    const file = resolve(root, '.' + (extname(path) ? decodeURIComponent(path) : '/index.html'));
    if (!file.startsWith(root + sep)) { response.statusCode = 404; response.end(); return; }
    try {
      const body = await readFile(file);
      const mime: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
      response.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream');
      if (request.method === 'HEAD') response.end(); else response.end(body);
    } catch { response.statusCode = 404; response.end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('Missing test port');
  return {
    origin: `http://127.0.0.1:${address.port}`,
    blockActivation(value: boolean) { blocked = value; },
    useWorker(source?: string) { workerSource = source; },
    activationRequests() { return activationRequests; },
    async close() {
      const done = new Promise<void>(resolve => server.close(() => resolve()));
      server.closeAllConnections();
      await done;
    },
  };
}
