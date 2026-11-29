import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { navigationRecoveryDocument } from './navigation-recovery.ts';

/** A separate bootstrap request would have the same failure as the main bundle. */
export function assetRecoveryBootstrap(): Plugin {
  return {
    name: 'asset-recovery-bootstrap',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'pwa/offline.html', source: navigationRecoveryDocument() });
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!['GET', 'HEAD'].includes(request.method ?? '') || request.url?.split('?')[0] !== '/pwa/offline.html') return next();
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.setHeader('Cache-Control', 'no-cache');
        response.end(request.method === 'HEAD' ? undefined : navigationRecoveryDocument());
      });
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html) => {
        const screen = readFileSync(new URL('./recovery.html', import.meta.url), 'utf8');
        // Paint the independent HTML immediately; React waits for these styles.
        html = html.replace(/<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="\/assets\/)[^>]*>/g,
          (tag) => tag.replace('<link', '<link data-rk-entry-style media="print" fetchpriority="high"'));
        return { html: html.replace('<div id="root"></div>', `<div id="root">${screen}</div>`), tags: [
        { tag: 'style', injectTo: 'head-prepend', children:
          "html { container: app-viewport / inline-size; } body { margin: 0; }" +
          readFileSync(new URL('./recovery.css', import.meta.url), 'utf8') },
        { tag: 'script', injectTo: 'head-prepend', children:
          readFileSync(new URL('./asset-recovery.js', import.meta.url), 'utf8') },
        { tag: 'template', attrs: { id: 'rk-recovery-template' }, injectTo: 'body-prepend',
          children: screen },
        ] };
      },
    },
  };
}
