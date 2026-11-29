// Health check of a dev container (docker-compose.yml):
//   node tools/docker/healthcheck.mjs <url>   healthy when the address answers without a
//                                             server error (an app);
//   node tools/docker/healthcheck.mjs built   healthy when the shared packages are built
//                                             (the `shared` watcher).
import { existsSync } from 'node:fs';

const [target] = process.argv.slice(2);

const BUILT = ['shared/dto/dist/index.js', 'packages/service-core/dist/index.js'];

try {
  if (target === 'built') {
    const missing = BUILT.filter((file) => !existsSync(file));
    if (missing.length > 0) throw new Error(`not built yet: ${missing.join(', ')}`);
  } else {
    const res = await fetch(target, { redirect: 'manual' });
    if (res.status >= 500) throw new Error(`${target} answered ${res.status}`);
  }
  process.exit(0);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
