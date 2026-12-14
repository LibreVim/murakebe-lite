/**
 * Produces the `runtime/` folder that ships inside the app. It keeps the same
 * layout as the repository so the server's own `new URL('../../web/dist', …)`
 * lookup resolves without any special casing:
 *
 *   runtime/apps/server/src/server.mjs   ← this bundle
 *   runtime/apps/web/dist/…          ← the built interface
 */
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.join(here, '..');
const repo = path.join(app, '..', '..');
const runtime = path.join(app, 'runtime');

await rm(runtime, { recursive: true, force: true });
await mkdir(path.join(runtime, 'apps', 'server', 'src'), { recursive: true });

await build({
  entryPoints: [path.join(repo, 'apps', 'server', 'src', 'index.ts')],
  outfile: path.join(runtime, 'apps', 'server', 'src', 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: false,
  minify: false,
  legalComments: 'none',
  logLevel: 'info',
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
});

await cp(path.join(repo, 'apps', 'web', 'dist'), path.join(runtime, 'apps', 'web', 'dist'), {
  recursive: true,
});

console.log('runtime ready');
