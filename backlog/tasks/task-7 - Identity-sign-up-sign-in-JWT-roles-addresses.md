---
id: TASK-7
title: 'Identity: sign-up, sign-in, JWT, roles, addresses'
status: In Progress
assignee:
  - '@YaroslavMichkivskyi'
created_date: '2026-11-08T14:38:00Z'
updated_date: '2026-12-01T11:12:00Z'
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
- [ ] #1 A customer signs up, signs in and sees the profile
- [ ] #2 The admin API without the admin role returns 403
- [ ] #3 A revoked refresh token cannot be used again
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria checked with evidence (tests, run output, screenshots)
- [ ] #2 Tests added / updated and green locally and in CI
- [ ] #3 Docs updated (spec, ADR, README / runbook) where behaviour changed
- [ ] #4 PR from task-<N> / bug-<N> to dev opened (docs/playbooks/close-task.md)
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
<!-- SECTION:NOTES:END -->
