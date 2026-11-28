import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

// ADR 0028: in the dev containers every node_modules is a volume built for Linux. A
// workspace package without one would see the host's node_modules through the bind
// mount (or none), and fail in ways that look like anything but this.

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const compose = readFileSync(join(root, 'docker-compose.yml'), 'utf8');

/** The workspace packages: every folder with a package.json under the workspace globs. */
function workspacePackages() {
  const globs = readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')
    .split('\n')
    .map((line) => /^\s*-\s*(\S+)\/\*\s*$/.exec(line)?.[1])
    .filter(Boolean);
  return globs.flatMap((parent) =>
    readdirSync(join(root, parent), { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(root, parent, d.name, 'package.json')))
      .map((d) => `${parent}/${d.name}`),
  );
}

/** The node_modules targets mounted by one volume list of docker-compose.yml. */
function mountedIn(anchor) {
  const start = compose.indexOf(`${anchor}\n`);
  assert.ok(start >= 0, `docker-compose.yml has no ${anchor}`);
  const lines = compose.slice(start).split('\n').slice(1);
  const items = [];
  for (const line of lines) {
    const item = /^\s+-\s+(\S+)$/.exec(line);
    if (!item) break;
    items.push(item[1].replace(/^'|'$/g, ''));
  }
  return items
    .map((item) => item.split(':')[1])
    .filter((target) => target?.endsWith('/node_modules'));
}

describe('node_modules volumes of the dev containers', () => {
  const expected = [
    '/repo/node_modules',
    ...workspacePackages().map((p) => `/repo/${p}/node_modules`),
  ];

  for (const anchor of ['x-repo: &repo', 'x-repo-docker: &repo-docker']) {
    it(`${anchor} mounts one for the root and every workspace package`, () => {
      assert.deepEqual(mountedIn(anchor).sort(), expected.sort());
    });
  }

  it('finds the packages it should (the check is not vacuous)', () => {
    assert.ok(workspacePackages().includes('apps/identity-service'));
    assert.ok(workspacePackages().includes('shared/dto'));
  });
});
