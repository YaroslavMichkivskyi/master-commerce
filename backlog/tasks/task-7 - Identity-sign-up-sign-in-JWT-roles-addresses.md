---
id: TASK-7
title: 'Identity: sign-up, sign-in, JWT, roles, addresses'
status: Done
assignee:
  - '@YaroslavMichkivskyi'
created_date: '2026-11-08T14:38:00Z'
updated_date: '2026-12-01T14:18:00Z'
labels:
  - mvp
  - speckit-full
  - backend
  - web
dependencies:
  - TASK-3
priority: medium
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Users and access control.

Scope:
- `identity-service`: sign-up, sign-in, JWT access + refresh (rotation, revocation), roles customer / admin, delivery addresses, argon2 hashing
- gateway: JWT check, roles on routes, rate limit on sign-in; the TASK-4 admin API requires admin
- web: sign-up, sign-in, sign-out, profile and addresses, protected pages

Spec: `specs/007-identity/`
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A customer signs up, signs in and sees the profile
- [x] #2 The admin API without the admin role returns 403
- [x] #3 A revoked refresh token cannot be used again
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria checked with evidence (tests, run output, screenshots)
- [x] #2 Tests added / updated and green locally and in CI
- [x] #3 Docs updated (spec, ADR, README / runbook) where behaviour changed
- [x] #4 PR from task-<N> / bug-<N> to dev opened (docs/playbooks/close-task.md)
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
speckit-full: spec specs/007-identity/ -> clarify -> plan (ADRs: token model, auth in gateway) -> tasks + test cases -> implement by phases: identity-service (users, argon2, JWT access + refresh rotation/revocation, roles, addresses) -> gateway (JWT check, roles, admin API admin-only, sign-in rate limit) -> web (sign-up, sign-in, sign-out, profile, addresses, protected pages) -> close-task
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verification (T018, 2026-12-01):
- NFR-001, sign-in (`pnpm --filter identity-service test:nfr`, PostgreSQL 17 in Testcontainers, the service in-process, 100 sign-ins each): one at a time P50 43.7 ms, P95 66.4 ms, max 77 ms; ten at once P50 114.8 ms, P95 153 ms, max 167.6 ms — limit 500 ms.
- NFR-001, the gateway's token check (`pnpm --filter api-gateway test:nfr`, the running gateway's verifier, 2 000 checks): P50 0.265 ms, P95 0.438 ms, max 1.136 ms — limit 5 ms.
- Full checks: format:check clean; turbo run lint typecheck test test:integration build --force — 31/31, none cached.
- Fresh clone of task-7 (450cd0b) in a throwaway container of the dev image, no .env: pnpm install --frozen-lockfile, format:check, turbo run lint typecheck test build — 28/28.
- Visual and journey tests in Docker: 69/69 (with and without JavaScript, a forged action refused).

Acceptance (2026-12-01):
- AC #1 (sign up, sign in, see the profile): TC-01, TC-02, TC-05 pass on the live stack; e2e journey.spec.ts with and without JavaScript (69/69 in Docker); identity auth.int.test.ts.
- AC #2 (admin API without the admin role → 403): TC-20 pass (GET and POST 403, nothing created); gateway auth.int.test.ts, catalog audit.int.test.ts.
- AC #3 (a revoked refresh token cannot be used again): TC-07 (after sign-out 401), TC-08 (reuse after 30 s → 401 and the sign-in revoked), TC-10 pass; identity auth.int.test.ts.
- AI review (/code-review high, branch vs origin/dev): 8 findings, all real. Fixed: a burst of sign-ins passing the per-e-mail limit (dd3001a); stale pnpm dev / test:visual references (7e842d8). Left by the owner: the visitor's X-Forwarded-For trusted until the edge proxy of TASK-19/TASK-34 (ADR 0027); version bump on a password change (412 re-reads the form); guards allowing an unmarked endpoint (the OpenAPI start-up check covers every route); service ports published on 127.0.0.1 locally; an account page sending to sign-in when identity is down and the access cookie expired; a trailing comma in GATEWAY_TRUSTED_PROXIES stopping the gateway.
- DoD #2 (green in CI) is left until the PR's CI run.

PR #16 opened (dev ← task-7); ADRs 0026–0028 accepted with it.

CI green on PR #16 (ci and visual, run of 0725900); merged as 6e04e3c. On the way CI found two tests too slow or too strict for a loaded 2-core runner: the datagen catalog checks (dc85972) and the gateway burst test (0725900).
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Identity for the shop. New identity-service (NestJS, its own PostgreSQL, owner / app roles): sign-up, sign-in, argon2id passwords (Node crypto.argon2), Ed25519 access tokens (15 min) and rotating refresh tokens (30 days, a 30 s grace, reuse revokes the sign-in), sign-out, password change ending other sessions, the profile and up to 10 EU delivery addresses with a default, roles customer / admin and the user:role command. The gateway checks tokens with the public key alone (ADR 0026), guards /me and the admin API (403 for a customer), passes the user on, limits sign-in (5 failures per e-mail, 50 per address, 429 with Retry-After) and forwards the identity API with OpenAPI; catalog records the admin as created_by / updated_by. The web app got sign-up, sign-in and account pages on server actions that work without JavaScript, the session in httpOnly cookies renewed by proxy.ts (ADR 0027), a dark header and an Account link the same for everyone. The whole dev stack now runs in Docker (ADR 0028); datagen writes one admin and three customers. Verified: full checks 31/31 forced, a fresh clone 28/28, e2e and visual tests 69/69 in Docker with and without JavaScript, test cases 33/33 on the live stack, NFR sign-in P95 66 ms (153 ms ten at once) and token check P95 0.44 ms. Risks: the sign-in limit trusts X-Forwarded-For until an edge proxy sets it (TASK-19 / TASK-34); counters are per gateway instance (TASK-25).
<!-- SECTION:FINAL_SUMMARY:END -->
