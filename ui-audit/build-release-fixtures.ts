import { resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { build, mergeConfig, type Plugin } from 'vite';
import config from '../vite.config';

/** Two real builds; the source checkout and deployed application are untouched. */
export default async function buildReleases() {
  const parent = resolve('test-results/release-fixtures');
  const root = resolve(parent, randomUUID());
  if (!root.startsWith(parent + sep)) throw Error('Invalid fixture output directory');
  process.env.RK_RELEASE_AUDIT_DIR = root;
  for (const release of ['A', 'B']) {
    const variant: Plugin = {
      name: 'audit-release-identity', enforce: 'pre',
      transform(code, id) {
        if (id.replaceAll('\\', '/').endsWith('/src/main.tsx')) {
          return code + `\nObject.assign(window, { __releaseAudit: '${release}' });`;
        }
        if (/\/(admin-frame|ceo-shell)\.css$/.test(id.replaceAll('\\', '/'))) {
          return code + `\n:root { --audit-release: ${release}; }`;
        }
      },
    };
    await build(mergeConfig(config, {
      configFile: false, logLevel: 'warn', plugins: [variant],
      build: { outDir: resolve(root, release), emptyOutDir: true },
    }));
  }
}
