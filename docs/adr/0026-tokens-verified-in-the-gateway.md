# 0026. Sessions: Ed25519 access tokens verified in the gateway, rotating refresh tokens, the user passed to services

- Status: accepted
- Date: 2026-11-28
- Deciders: project owner

## Context and problem statement

TASK-7 (`specs/007-identity/`, research R-2…R-4) adds accounts and the `customer` /
`admin` roles. Every request through api-gateway must be checked without making
identity-service a hop on every call (spec NFR-001), the catalog admin API must be
admin-only, a stolen refresh token must stop working once it is noticed (spec FR-012),
and the services behind the gateway need to know who is acting — ADR 0022 §4 keeps
`created_by` / `updated_by` / `deleted_by` null until sign-in exists. Orders (TASK-10)
and the admin panel (TASK-12) will rely on the same answers, so the decision outlives
the task.

## Considered options

- Opaque access tokens looked up in identity on every request
- JWT access tokens signed with a shared secret (HS256)
- JWT access tokens signed with an Ed25519 key by identity, verified with the public
  key by the gateway; every service verifying the token itself as an alternative to
  the gateway passing the user on

## Decision

**Ed25519 JWTs checked once, at the door.**

- **Access token:** a JWT (`alg: EdDSA`), `iss: master-commerce-identity`,
  `aud: master-commerce`, `sub` = user id, `role`, 15 minutes, a `kid`. Only
  identity-service holds the private key (`IDENTITY_JWT_PRIVATE_KEY`); the gateway holds
  the public key (`GATEWAY_JWT_PUBLIC_KEY`) and verifies locally. No key is committed;
  `docker compose up` (its `setup` service) generates a local pair into `.env`.
- **Refresh token:** 32 random bytes, stored only as SHA-256, 30 days, usable once. One
  sign-in is one *family*; using a token retires it and issues the next. The latest
  retired token of a family may be used again for 30 seconds (two tabs, a lost answer),
  as Okta, Auth0 and WorkOS allow; any other reuse revokes the whole family.
- **The gateway guards routes:** every route is `@Public()`, `@SignedIn()` or
  `@RequireRole(...)` (service-core; the OpenAPI document refuses an unmarked one); no or
  a bad token on a guarded route → `401`, a wrong role → `403`. Behind the gateway the same
  markers are checked against the passed-on user by service-core's `UserHeadersGuard`.
- **The user is passed on, not re-verified:** the gateway never forwards a client's
  headers, so an `X-User-Id` / `X-User-Role` a client sends goes nowhere; the guard puts
  the verified user into the request context, and every call to a service sends both
  headers from it (service-core `correlationHeaders()`). Services are reachable only
  from the gateway and trust these headers and nothing else. This amends ADR 0022 §4: the `*_by` columns are filled with
  `X-User-Id` from TASK-7 on.

Why not opaque tokens: a call to identity on every request, and identity's outage
would take down every signed-in page. Why not HS256: whoever verifies could also mint
tokens, and every verifier would hold the secret. Why not every service verifying: each
would need the key, the clock rules and the code, while the gateway is already the only
door (ADR 0021).

## Consequences

- A token cannot be revoked before it expires: a role taken back, or a password
  changed, takes effect for access tokens within 15 minutes. Refresh tokens are revoked
  at once.
- The services must stay unreachable from outside; a service exposed directly would
  trust forged headers. Compose keeps their ports on `127.0.0.1`; the deployment
  (TASK-19) must keep them on the internal network.
- One signing key; rotating it means listing two public keys in the gateway by `kid` —
  revisit when the shop is deployed (TASK-19).
- Refresh token rows are never deleted by the service (ADR 0022 §9); a purge of long
  expired rows is an operator job once the table grows.
