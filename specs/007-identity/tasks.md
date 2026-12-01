# Tasks: Identity

**Input**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/http.md](contracts/http.md)
**Tests**: required (constitution IV); each step ships with its tests.
Each phase is one or more reviewed commits (`start-task.md` step 6).
Nothing is installed on the host: the new tools are npm packages with prebuilt binaries.

## Phase 1 — Decisions and contracts (R-2…R-6)
- [X] T001 ADR 0026 (access tokens verified in the gateway, rotating refresh tokens with
  a 30 s grace and reuse detection, trusted user headers), ADR 0027 (web session in
  httpOnly cookies, server actions, renewal in `proxy.ts`); ADR index, roadmap ADR list;
  ADR 0022 §4 (`*_by` filled from TASK-7, FR-023)
- [X] T002 [P] `shared/dto/src/identity/`: sign-up, sign-in, refresh, sign-out,
  session, profile, password, address DTOs with validation (FR-003, FR-015) and OpenAPI;
  unit tests of the rules in identity-service (password 7 / 8 / 128 / 129, = e-mail;
  phone, country, postal code) — `shared/` is tested by the apps that use it
  (`shared/README.md`), so T002 is done after T003

## Phase 2 — identity-service skeleton (R-7, data-model)
- [X] T003 `apps/identity-service`: package (`jose`, `@node-rs/argon2` come with T005, where first used), env
  (`IDENTITY_PORT` 3003, database URLs; `IDENTITY_JWT_PRIVATE_KEY` with T005), the
  service-core chassis, Drizzle, `db:migrate`; migrations `0000_init`, `0001_app_role`,
  `0002_identity`; `schema.ts`; integration tests: schema, checks and indexes,
  `identity_app` rights (no `DELETE`, no DDL), refusal to start as the owner
- [X] T004 `tools/scripts/preflight.mjs` + `session-keys.mjs`: a local Ed25519 pair into
  `.env` when missing or not a pair; tests with `node --test` (package `dev-scripts`, run
  by `turbo run test`); the identity settings of `.env.example` and the `dev` script came
  with T003, `GATEWAY_TRUSTED_PROXIES` comes with T011

## Phase 2b — The dev stack in Docker (FR-050…FR-053, R-9; TASK-40)
- [X] T020 `tools/docker/dev.Dockerfile`; Compose `setup`, `shared` (the shared packages'
  watcher), one container per app (catalog and identity migrate first), `tools`; in-network URLs; polling; `node_modules` volumes + the test that every
  workspace package has one; preflight (env, keys, ports) in `setup`; root scripts
  `dev` / `stop` / `reset` and `apps/web/scripts/visual.mjs` removed; CI unchanged
- [X] T021 ADR 0028 (supersedes 0018), README (every command through Docker),
  `docs/technologies.md`, `docs/web-guidelines.md` and `AGENTS.md` (the visual-test
  command); fresh clone on Windows: `docker compose up`, the 3 s reload measured; TASK-40
  closed with a note

## Phase 3 — Accounts and sessions (FR-001…FR-005, FR-010…FR-014, US-1…US-3, R-1…R-3)
- [X] T005 `src/auth/passwords.ts` (argon2id via `crypto.argon2()`, PHC string, dummy hash, `needsRehash`) and
  `src/auth/tokens.ts` (EdDSA JWT; refresh token create / hash); unit tests: claims,
  lifetime, hash ≠ password, parameters
- [X] T006 sign-up, sign-in, refresh (rotation statement, 30 s grace, reuse revokes the
  family), sign-out; an injected clock; OpenAPI; integration tests: US-1…US-3 bullets,
  concurrent refresh, expiry, older used token, the table holds no raw token, no
  secret in captured logs (NFR-002)
- [X] T007 service-core auth markers (`@SignedIn`, `@RequireRole`, `UserHeadersGuard`,
  `@CurrentUser`, OpenAPI security); `GET/PATCH /me`, `PUT /me/password` (revokes other families) with `If-Match`;
  `user:role` command; integration tests

## Phase 4 — Addresses (FR-015, FR-016, US-4)
- [X] T008 `/me/addresses…`: list, add, edit, soft delete, default rules under a lock on
  the user, limit 10; OpenAPI; integration tests: every US-4 bullet, another user's id →
  `404`, two concurrent "make default" leave exactly one

## Phase 5 — Gateway (FR-020…FR-023, US-5, US-6, R-4, R-5)
- [X] T009 `src/auth/`: token verification, global guard (`userAuth: 'bearer'`) for the markers,
  `bearer` scheme in OpenAPI; user headers set, client ones dropped; `@RequireRole('admin')` on
  the three admin controllers; tests: the matrix of no / bad / expired / customer /
  admin on public, me and admin routes; the OpenAPI security of every route
- [X] T010 `src/identity/`: identity client, auth and me controllers forwarding per
  ADR 0021; env `IDENTITY_SERVICE_URL`; tests with a stub identity: every route, status,
  body, `ETag`
- [X] T011 sign-in limiter (R-5) with trusted `X-Forwarded-For`; unit tests with a fake
  clock: 5 failures → `429` + `Retry-After`, success clears, 50 per address, another
  address unaffected, sweep bounds memory
- [X] T012 catalog admin records `X-User-Id` in `created_by` / `updated_by` /
  `deleted_by` (FR-023); catalog integration tests, one through the gateway with an
  admin token

## Phase 6 — Web (FR-030…FR-034, R-6)
- [X] T013 `lib/session.ts` (cookies, flags), `lib/identity.ts` (typed gateway calls,
  forwards the client address), `proxy.ts` (renewal, redirects, `next` validation);
  unit tests
- [X] T014 pages `/sign-up`, `/sign-in`, `/account`, `/account/password`,
  `/account/addresses`, server actions, forms from `components/ui`; `noindex`,
  `robots.txt` disallow; the header's "Account" link; tests with a stubbed gateway;
  the rendering test proves catalog pages read no cookie; reference screenshots updated
  (`docker compose -f apps/web/e2e/compose.yaml run --rm --build tests --update-snapshots`)
- [X] T015 Playwright journey (in the Docker run): sign-up → profile → add address →
  sign-out → sign-in, with JavaScript on and off; an action with a foreign `Origin` is
  refused; **then the stack is started with generated data and the pages and both
  Swagger UIs are opened for the owner to see**

## Phase 7 — Data, docs and verification
- [X] T016 [P] datagen: one admin and three customers (`tools/datagen/src/identity/`),
  documented passwords; integration test
- [X] T017 [P] README (identity-service, `user:role`, local users, keys made by
  `setup` on `docker compose up`), `docs/technologies.md` (`jose`, Node's
  `crypto.argon2()`, server actions, `proxy.ts`), `docs/web-guidelines.md` (account
  pages), `docs/roadmap.md` (TASK-41 before checkout), `quickstart.md`
- [X] T018 NFR test (on demand): sign-in P95, the guard's added time; full checks
  (`format:check`, `turbo run lint typecheck test test:integration build --force`),
  fresh clone; notes in TASK-7
- [X] T019 run the test cases ([test-cases.md](test-cases.md),
  `docs/playbooks/test-cases.md`); failures fixed as reviewed steps and re-run; Coverage
  and Result columns updated, the summary line in the PR
