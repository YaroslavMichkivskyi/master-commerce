# Implementation Plan: Identity

**Branch**: `task-7` | **Date**: 2026-11-28 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/007-identity/spec.md`

## Summary

A new identity-service (NestJS, its own PostgreSQL database, the catalog's chassis)
keeps users, roles, delivery addresses and refresh tokens. Passwords are hashed with
argon2id. Sign-in answers an Ed25519-signed JWT access token (15 min) and an opaque
refresh token (30 days) that is rotated on every use; a used or revoked one revokes its
whole sign-in. The gateway verifies access tokens itself with the public key, guards
`/api/v1/me/…` (signed in) and `/api/v1/admin/…` (`admin`), passes the verified user to
the services, forwards the identity API and limits sign-in attempts per client. The web
app keeps the session in httpOnly cookies, renews it in `proxy.ts`, and adds sign-up,
sign-in and account pages whose forms are server actions working without JavaScript;
catalog pages stay one cached HTML for everyone. Decisions: [research.md](research.md);
schema: [data-model.md](data-model.md); endpoints and pages:
[contracts/http.md](contracts/http.md).

## Technical Context

**Language/Version**: TypeScript 6.0.3 (strict) on Node.js 24 LTS — as before

**Primary Dependencies**: new — `jose` 6.2.18 (identity, gateway); argon2id from
Node 24's `crypto.argon2()` (research R-9), no native package. As before: NestJS 12.4, Drizzle 0.45.4 + `pg` 8.23.1,
service-core; Next.js 16.4.5 + React 19.3.1.

**Storage**: the identity database (already in Compose since TASK-2): `app_user`,
`refresh_token`, `address`; roles `identity` / `identity_app`

**Testing**: Vitest; Testcontainers for identity integration tests; a stub identity and
a test key pair for the gateway; pages and `proxy.ts` with a stubbed gateway for web;
Playwright journey in the existing Docker run (ADR 0019)

**Target Platform**: as before (Windows / macOS / Linux hosts, `ubuntu-24.04` CI);
password hashing is Node's own `crypto.argon2()` (research R-9 amends R-1): nothing native

**Project Type**: monorepo; new `apps/identity-service`; api-gateway, web, shared/dto,
datagen, root scripts and `.env.example` changed

**Performance Goals**: sign-in P95 < 500 ms; the token check < 5 ms per gateway request
(NFR-001)

**Constraints**: forms work without JavaScript; catalog pages read no cookie; no
secret or key committed; the service role has no `DELETE`

**Scale/Scope**: 11 identity endpoints (+ the same in the gateway), guards on the 24
admin endpoints, 5 web pages and a sign-out action

## Constitution Check

| Principle | Status | Evidence |
|---|---|---|
| I. Ordinary shop, no speculative features | pass | the account set of a usual B2C shop; no OAuth, 2FA or session list; one key, no rotation machinery |
| II. Spec is the source of truth | pass | every FR mapped below; FR-023 and the refresh grace added to the spec with the owner before planning went on |
| III. Local first, explicit data access | pass | Drizzle; the refresh rotation is one hand-written `UPDATE … RETURNING` (R-3, ADR 0005); everything in Compose |
| IV. Tests ship with the change | pass | R-8 — every AC has an integration test; the Playwright journey covers AC #1 in the browser |
| V. Observable and documented | pass | service-core chassis; every endpoint in both OpenAPI documents with its security; no secret in logs (NFR-002, the logger's redaction list extended) |
| VI. No scope creep, decisions recorded | pass | ADR 0026 (tokens and the gateway guard), ADR 0027 (web session) |
| VII. Git workflow and approval | pass | branch `task-7`, reviewed steps |
| Gate: versions pinned, cross-platform | pass | two new dependencies pinned, prebuilt binaries for every OS |

## Requirement mapping

| Requirement | Design | Verified by |
|---|---|---|
| FR-001 | `POST /auth/sign-up`, e-mail normalised, `UNIQUE (email)` | int: sign-up, duplicate in another case → `409`, role `customer` |
| FR-002 | argon2id PHC (R-1); logger redacts `password*`, `*Token`, `authorization` | unit: hash ≠ password; int: no password or token in captured logs |
| FR-003 | DTO rule 8–128, ≠ e-mail | unit: 7 / 8 / 128 / 129 characters, password = e-mail |
| FR-004 | `GET/PATCH /me`, `PUT /me/password` | int: read, rename with `If-Match`, wrong current password → `400` |
| FR-005 | `user:role` command as the owner role; datagen users (R-7) | int: grant and take back; sign-up never yields `admin` |
| FR-010 | sign-in with the dummy hash for unknown e-mails (R-1) | int: same `401` body for both; timing within 20 % over 20 tries (on demand) |
| FR-011 | EdDSA JWT, 900 s (R-2) | unit: claims, lifetime; gateway: wrong `aud`, expired, other key → `401` |
| FR-012 | rotation statement, 30 s grace for the latest used token, reuse revokes the family (R-3) | int (fake clock): reuse within 30 s → new pair, both children work; after 30 s → `401` and the family is dead; an older used token within 30 s → `401` + family revoked; two concurrent refreshes → both `200`; expiry |
| FR-013 | sign-out and password change revoke (R-3) | int: after sign-out refresh → `401`; after a change the other session's refresh → `401`, the current one works |
| FR-014 | `token_hash` = SHA-256, the token never stored | int: the table holds no presented token |
| FR-015, FR-016 | `/me/addresses…`, partial unique default, lock on the user (data-model) | int: limit 10, first is default, default moves on delete, field errors, another user's id → `404` |
| FR-020 | gateway `IdentityModule`: controllers per endpoint, `forward()` (ADR 0021) | gateway int: every route forwarded with status, body, `ETag` |
| FR-021 | global guard, `@Public / @SignedIn / @RequireRole` of service-core (R-4), user headers set, client ones dropped | gateway int: matrix of no token / bad / customer / admin on public, me and admin routes; OpenAPI security per route |
| FR-022 | in-memory windows, trusted `X-Forwarded-For` (R-5) | gateway unit with a fake clock: 5 failures → `429` + `Retry-After`, success clears, 50 per address, another address unaffected |
| FR-023 | catalog admin common code reads `X-User-Id` into the write statements' `*_by` | catalog int: create / update / delete / restore record the user; through the gateway with an admin token |
| FR-030 | pages and server actions (R-6) | web: each page renders; Playwright journey with JavaScript off |
| FR-031 | `mc_at` / `mc_rt` cookies, renewal in `proxy.ts` (R-6) | web: cookie flags; expired access + valid refresh → renewed; refused refresh → cookies cleared, redirect |
| FR-032 | `proxy.ts` matcher `/account/:path*`, `dynamic` pages, `noindex`, `robots.txt` | web: redirect with `next`; `next=//evil` ignored; robots disallow |
| FR-033 | header's static "Account" link; no `cookies()` outside account code | web rendering test: catalog pages render with no request store; visual screenshots updated |
| FR-034 | server actions' same-origin check + `SameSite=Lax` (R-6) | web e2e: an action posted with a foreign `Origin` is refused |
| FR-050…FR-053 | dev image, Compose services `setup`, `migrate`, apps, `tools`; polling; bind-mounted source with `node_modules` in volumes (R-9) | a fresh clone: `docker compose up -d --wait` → shop on 3000; an edit under `apps/*` seen within 3 s (measured on Windows); every README command run in `tools`; the volume test; ADR 0028 |
| NFR-001 | argon2 parameters (R-1), local verification (R-2) | `test:nfr`: sign-in P95, guard overhead |
| NFR-002 | redaction, problem filter answers no internals | int: captured logs and error bodies |
| US-1…US-6 | the FRs above | each US's acceptance bullets are test cases in `test-cases.md` |

## Project Structure

```
shared/dto/src/identity/            # sign-up, sign-in, session, profile, password, address DTOs
apps/identity-service/              # new, the layout of catalog-service
  drizzle/0000_init.sql 0001_app_role.sql 0002_identity.sql
  src/env.ts  src/db/  src/migrate.ts  src/role-command.ts
  src/auth/      # sign-up, sign-in, refresh, sign-out; passwords.ts, tokens.ts
  src/users/     # UsersService: the one reader and writer of app_user
  src/account/   # /me: profile, password (AccountService)
  src/addresses/ # /me/addresses
  test/          # Testcontainers integration tests
  nfr/sign-in.nfr.test.ts
apps/api-gateway/src/
  auth/          # guard, decorators, token verification, sign-in limiter
  identity/      # identity client, auth and me controllers
  catalog/admin/ # @RequireRole('admin') on the three controllers
packages/service-core/src/auth.ts  # the markers, UserHeadersGuard, @CurrentUser()
apps/web/
  proxy.ts                         # renewal and redirects for /account
  lib/session.ts lib/identity.ts   # cookies; typed gateway calls
  app/sign-up/ app/sign-in/ app/account/ (page, password/, addresses/), actions.ts
  components/account/              # forms built from components/ui
  components/shop/header.tsx       # the "Account" link
tools/datagen/src/identity/        # local users
tools/scripts/preflight.mjs        # generates the local key pair into .env
docker-compose.yml (unchanged), .env.example, package.json (`dev`: identity build + migrate)
docs/adr/0026-…, 0027-…
```

## Docs touched in this task

- ADR 0026 — access tokens (Ed25519 JWT, verified in the gateway), rotating refresh
  tokens with reuse detection, trusted user headers to the services.
- ADR 0027 — the web session: httpOnly cookies, server actions, renewal in `proxy.ts`,
  catalog pages never read it.
- ADR 0028 — the dev stack in Docker (supersedes ADR 0018); `TASK-40` closed by this task.
- ADR index, `docs/roadmap.md` ADR list; ADR 0022 §4 (the `*_by` columns are filled
  from TASK-7 on, FR-023).
- `docs/technologies.md`: the planned "JWT, argon2" row → `jose` and Node's `crypto.argon2()`,
  in use; Next.js server actions and `proxy.ts` (first use).
- `docs/web-guidelines.md`: account pages — per request, `noindex`, the only code that
  reads the session.
- README: identity-service, the `user:role` command, local users and passwords; the
  `.env` keys made by `setup` on `docker compose up`.
- `specs/007-identity/quickstart.md`, `test-cases.md` (with `tasks.md`).

## Decided with the owner

- Session in httpOnly cookies set by the web server; forms work without JavaScript.
- Password reset by e-mail → TASK-17.
- Passwords 8–128 characters, not equal to the e-mail, no composition rules.
- Addresses: EU member states only, at most 10 per account.
- Refresh reuse: a 30-second grace for the latest used token, as the large identity
  providers do (R-3).
- The catalog's `*_by` audit columns are filled in this task (FR-023).
- Nothing but Docker on the host: the whole dev stack runs in containers (R-9); no
  native package for passwords.
