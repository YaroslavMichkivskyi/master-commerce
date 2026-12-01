# 0028. The whole development stack runs in Docker; the host needs Docker only

- Status: accepted
- Date: 2026-11-28
- Deciders: project owner

## Context and problem statement

ADR 0018 ran the infrastructure in Compose and the apps on the host, which needs Node.js
and pnpm on every machine and builds native packages for each OS (TASK-7 brought a
password-hashing package with a binary per platform). The owner wants nothing on the
host but Docker (TASK-7 `specs/007-identity/` research R-9; it closes TASK-40). The
apps must still reload on a change within about 3 seconds on Windows, and what the tools
write — the lockfile, migrations, reference screenshots, formatting — must land in the
working tree.

## Considered options

- Apps on the host (ADR 0018)
- The source synced into the containers (`docker compose watch`)
- The source bind-mounted into one dev image, `node_modules` in volumes, watchers polling

## Decision

**One dev image, the repo bind-mounted, every command in a container.**

- `tools/docker/dev.Dockerfile`: `node:24.22.3-bookworm-slim`, pnpm 10.15.0, `procps`
  (Nest's watch mode stops the old process with `ps`). No source in the image.
- `docker-compose.yml`: `setup` (one-shot: `.env`, the local session keys, the host port
  check, `pnpm install` for Linux), the infrastructure (as in ADR 0018), `shared` (the
  one watcher of `shared/dto` and `packages/service-core`, so no two containers write
  the same `dist/`), one container per app — `catalog-service`, `identity-service`
  (each migrates its database first), `api-gateway`, `web` — with hot reload, its own
  logs, restart and health check, ports on `127.0.0.1`; and `tools` (profile `tools`)
  for every other command: `docker compose run --rm tools pnpm <script>`.
- The repo is mounted at `/repo`; `node_modules` of the root and of every workspace
  package, the pnpm store and `apps/web/.next` are named volumes, so the host's files
  never mix with Linux builds. `tools/scripts/volumes.test.mjs` fails when a workspace
  package has no volume.
- Bind mounts from Windows and macOS deliver no file events into the container, so the
  watchers poll: TypeScript's (Nest, the shared packages) by `watchOptions` in
  `tsconfig.base.json`; Next's dev server runs on webpack with `WATCHPACK_POLLING=500`
  (Turbopack does not poll; production builds stay on Turbopack). Measured on Windows:
  a page edit shows in 2.1–2.4 s, a service restarts in about 2.5 s.
- Compose sets the addresses inside its network — the databases, `catalog-service`,
  `api-gateway` — so the apps reach each other by service name, as on a server; `.env`
  keeps ports, passwords and keys.
- Integration tests run in `tools` with the host's Docker socket mounted;
  Testcontainers reaches its containers through `host.docker.internal`.
- The visual tests keep their own image and stack (`apps/web/e2e/compose.yaml`),
  started with `docker compose` from the host as CI does.
- Passwords are hashed with Node's own `crypto.argon2()`, so no package has a native
  binary at all.
- CI keeps running on the GitHub runner with Node from `.nvmrc`.

Why not the host: what the owner wants to stop. Why not `docker compose watch`: files
written in a container (the lockfile, migrations, screenshots) would never reach the
working tree.

## Consequences

- A fresh machine needs Docker and Git; the first `docker compose up` takes minutes
  (image, install), later ones seconds.
- Polling costs CPU while the stack runs, and Next's dev server uses webpack, not the
  Turbopack of the builds: a bundler difference shows only in `next build` (CI, the
  visual tests). Revisit when Turbopack can poll.
- Every new workspace package needs its `node_modules` volume in `docker-compose.yml`
  (the volume test says so).
- The editor (and a coding agent with its own connections) stays on the host. For its
  IntelliSense, ESLint and Prettier a host `pnpm install` is optional: that
  `node_modules` is read by the editor only, never by the containers. A Dev Container
  for the editor was tried and dropped: an agent inside it would lose what is set up on
  the host.
- Supersedes ADR 0018.
