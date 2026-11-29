import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

export async function registerFrontend(
  app: FastifyInstance, enabled: boolean,
  root = fileURLToPath(new URL('../../frontend/dist/', import.meta.url)),
) {
  if (enabled) {
    await app.register(fastifyStatic, {
      root,
      wildcard: false,
      setHeaders(reply, file) {
        // A fresh document must point to the current release, including SPA deep links.
        if (file.endsWith('/index.html') || file.endsWith('\\index.html')) {
          reply.header('cache-control', 'no-cache');
        }
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0];
    if (enabled && (request.method === 'GET' || request.method === 'HEAD') &&
        path !== '/api' && !path.startsWith('/api/') &&
        path !== '/assets' && !path.startsWith('/assets/') && !path.split('/').pop()?.includes('.')) {
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ message: 'Halaman tidak ditemukan.' });
  });
}
