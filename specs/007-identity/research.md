# Research: Identity

Decisions behind `plan.md`. Each: what was chosen, why, what else was weighed.

## R-1 Password hashing — argon2id via `@node-rs/argon2`

- **Chosen:** argon2id, `memoryCost 19456` KiB, `timeCost 2`, `parallelism 1` (the
  OWASP Password Storage Cheat Sheet minimum), the encoded PHC string stored as is, so
  the parameters can be raised later and old hashes still verify (`needsRehash` on
  sign-in). Library `@node-rs/argon2` 2.2.2: N-API with prebuilt binaries for Windows,
  macOS and Linux (x64 / arm64, glibc and musl), no compiler on any host or image.
- **Cost, measured** (dev container, 20 cores, 2026-11-29): one hash 24 ms; 100 sign-ins
  at the same instant — the last done after 629 ms with libuv's default 4 threads, 434 ms
  with 8. `crypto.argon2()` runs in the libuv pool, so the event loop keeps serving other
  requests, and the pool caps the memory in use at threads × 19 MiB. argon2 runs only on
  sign-up, sign-in and password change; refresh is a SHA-256, a request a signature check.
- **Unknown e-mail:** the service verifies the password against a fixed dummy hash
  made at start-up with the same parameters, so a wrong e-mail costs the same time as a
  wrong password (FR-010).
- **Weighed:** `argon2` (node-gyp-build, the same algorithm, but falls back to compiling
  where no prebuild matches); bcrypt (not memory-hard, 72-byte limit); scrypt from
  `node:crypto` (no dependency, but argon2id is the current recommendation the task
  names).

## R-2 Access token — a JWT signed with Ed25519, verified in the gateway

- **Chosen:** `alg: EdDSA` (Ed25519), claims `iss: master-commerce-identity`,
  `aud: master-commerce`, `sub` = user id, `role`, `iat`, `exp` = `iat` + 900 s. Signed by
  identity-service with its private key, verified by the gateway with the public key
  from its settings — no call to identity per request (FR-011, NFR-001), and the
  gateway cannot issue tokens. A clock skew of 30 s is tolerated. Library `jose` 6.2.18
  (no dependencies, Ed25519 via WebCrypto in Node 24).
- **Keys:** PEM in settings — `IDENTITY_JWT_PRIVATE_KEY` (identity), `GATEWAY_JWT_PUBLIC_KEY`
  (gateway). No key is committed: `tools/scripts/preflight.mjs` generates a local pair
  into `.env` when it is missing; tests generate their own. A `kid` names the key, so a
  later rotation can list two public keys; one key is configured in the MVP.
- **Weighed:** HS256 with a shared secret (the gateway could mint tokens; every service
  that checks tokens would hold the secret); RS256 (bigger keys and tokens, slower
  signing, no gain here); fetching a JWKS from identity at start (a start-up dependency
  between two services for what a setting gives); opaque access tokens looked up per
  request (a call to identity on every request).

## R-3 Refresh token — opaque, rotated, with reuse detection

- **Chosen:** 32 random bytes, base64url, sent to the client; the database keeps its
  SHA-256 (FR-014: a fast hash is enough for 256 random bits). A row per token: `family_id`
  (one per sign-in), `issued_at`, `expires_at` = issue + 30 days, `used_at`, `revoked_at`.
- **Rotation is one statement:** `UPDATE refresh_token SET used_at = now() WHERE
  token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
  RETURNING …`, then the new token is inserted in the same transaction. Of two
  concurrent refreshes exactly one gets the row; the other finds a used token.
- **Grace (FR-012):** a used token whose `used_at` is less than 30 s ago and that is the
  latest used token of its family (no token of the family used after it), not revoked
  → a new pair in the same family; the token issued by the first use stays valid too.
  So two tabs that refresh at once both keep the session. This is what the large
  identity providers do: Okta keeps the previous refresh token valid for a grace period
  of 0–60 s, 30 s by default; WorkOS AuthKit has a 30 s replay window; Auth0 has a
  configurable reuse interval in which only the most recently superseded token may be
  exchanged again; Ory Hydra a rotation grace period of at most 5 minutes. The cost, as
  the IETF OAuth group notes: a thief who replays within the window is not detected —
  30 s keeps that window short.
- **Reuse:** any other used token, or a revoked one → `401` and `UPDATE … SET
  revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL` (FR-012, US-3). An
  unknown or expired token → `401` without touching the family.
- **Sign-out** revokes the family of the presented token; a password change revokes
  every family of the user except the current one (FR-013) — the web passes the current
  refresh token with the change.
- **Growth:** rows are never deleted by the service (its role has no `DELETE`,
  ADR 0022 §9). At the MVP's volume that is fine; a purge of rows expired for more than
  30 days is a later operator job, not in this task.
- **Weighed:** a refresh JWT (cannot be revoked without a store anyway); one token per
  user (sign-in on a second device would sign out the first); no grace at all (two
  tabs after 15 idle minutes would sign the customer out); answering the same child
  token again in the grace, as some providers do (needs the raw child token stored,
  against FR-014).

## R-4 Gateway — one guard, route roles, trusted identity headers

- **Chosen:** a global guard in api-gateway reads `Authorization: Bearer`, verifies it
  (R-2) and puts `{ userId, role }` on the request. Routes are marked:
  `@Public()` (default for the catalog storefront and categories), `@SignedIn()`
  (`/api/v1/me/…`), `@RequireRole('admin')` on the three admin controllers — markers of
  service-core, so every service and the gateway use the same ones; behind the gateway
  service-core's `UserHeadersGuard` checks them against the passed-on user. A bad token on a
  public route is ignored (the route needs none); on a guarded one → `401`; a wrong role
  → `403`, both as problems with `WWW-Authenticate: Bearer` on `401`.
- **To the services:** the gateway never forwards a client's headers (every call to a
  service is built anew), so an `X-User-Id` / `X-User-Role` a client sends goes nowhere.
  The guard puts the verified user into service-core's request context, and
  `correlationHeaders()` — already on every call to a service — adds both headers from
  it: no controller passes the user by hand. Services are reachable only
  from the gateway (internal network; local ports on `127.0.0.1`), so they trust those
  headers and nothing else.
- **OpenAPI:** a `bearer` security scheme; every guarded route declares it with its
  `401` / `403` answers (ADR 0014).
- **Weighed:** services verifying the JWT themselves (each would need the key and the
  same code; the gateway is already the only door — ADR 0021); Passport (`@nestjs/passport`
  adds two packages for a check of 30 lines with `jose`).

## R-5 Sign-in limit — in-memory windows in the gateway

- **Chosen:** a small fixed-window counter in the gateway, keyed by
  `sha256(lower(email)) + client address` (failures, limit 5 per 15 min) and by client
  address (all attempts, limit 50 per 15 min). A success clears the e-mail key. Over the
  limit → `429` problem with `Retry-After` in seconds, before identity is called. Old
  windows are dropped on access and by a periodic sweep, so memory stays bounded.
- **The client address:** the browser talks to the web server, the web server to the
  gateway, so the gateway must take the address from `X-Forwarded-For`. The gateway
  trusts it only from the hops in `GATEWAY_TRUSTED_PROXIES` (Express `trust proxy`;
  default `loopback` locally); the web app forwards the address it received. Without
  this every visitor would share the web server's address and one guesser would lock
  everyone out.
- **Weighed:** `@nestjs/throttler` now (TASK-25 compares it with alternatives and adds
  shared storage; the sign-in rule needs a failure-only counter the throttler does not
  have); limiting in identity (it does not see the client).

## R-6 Web session — httpOnly cookies, server actions, renewal in `proxy.ts`

- **Cookies:** `mc_at` (access token, `Max-Age` 900) and `mc_rt` (refresh token,
  `Max-Age` 30 days), both `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when
  `SITE_URL` is `https` (FR-031). No cookie is read by catalog pages (FR-033).
- **Forms:** sign-up, sign-in, profile, password, addresses and sign-out are `<form>`s
  with server actions: without JavaScript they post and the page re-renders with the
  action's result (React 19 `useActionState` progressive enhancement); with JavaScript
  the same actions run without a reload (FR-030).
- **Renewal:** `apps/web/proxy.ts` (Next 16's request hook) runs only for `/account/:path*`:
  no `mc_at` but an `mc_rt` → it calls the gateway's refresh and sets both cookies on
  the response and on the request it passes on; a refused refresh clears them. No
  session at all → redirect to `/sign-in?next=<path>`. `next` is accepted only as a
  path of the shop (`/` followed by anything but `/` or `\`).
- **CSRF (FR-034):** server actions accept only same-origin posts (Next compares
  `Origin` with the host and refuses others) and the cookies are `SameSite=Lax`; a test
  posts an action with a foreign `Origin` and expects a refusal.
- **Weighed:** NextAuth / Auth.js (a second session layer over our own tokens);
  tokens in `localStorage` (readable by any injected script, and nothing works without
  JavaScript); a route handler API per form (more code than server actions for the same
  no-JS behaviour).

## R-7 identity-service — the catalog's skeleton

- Same chassis as catalog-service: service-core (config, logs, health, metrics,
  problems, OpenAPI), Drizzle + `pg`, two roles (`identity` owner for `db:migrate`,
  `identity_app` for the service), `uuid_v7()`, versions with `If-Match` on profile and
  address changes, soft delete of addresses (ADR 0022). Port 3003.
- **Admin accounts (FR-005):** `pnpm --filter identity-service user:role <email> admin`
  (and `customer` to take it back) runs as the owner role, like `db:migrate`. The data
  generator writes one admin and three customers for local data.
- **Weighed:** an admin created from settings at start-up (a password in `.env` for
  ever, and a start-up side effect).

## R-8 Tests

- identity: unit (password rules, e-mail normalisation, address rules), integration with
  Testcontainers — sign-up / sign-in / refresh rotation, concurrent refresh, reuse
  revokes the family, sign-out, password change revokes others, address rules and
  ownership, roles of `identity_app`, the role command.
- gateway: the guard with a test key pair (no token, bad signature, expired, wrong `aud`,
  unknown role, customer on admin → 403, admin passes), forwarded user headers and the
  client's ones dropped, sign-in limit with a fake clock, OpenAPI security per route.
- web: account pages render from a stubbed gateway; `proxy.ts` renewal and redirects;
  `next` validation; a foreign-origin action refused; catalog pages read no cookie
  (rendering test). A Playwright journey sign-up → profile → address → sign-out, with and
  without JavaScript, in the existing Docker run.
- NFR-001: an on-demand test (`test:nfr`) of sign-in P95 and the guard's added time.

## R-9 The whole dev stack in Docker (owner, 2026-11-28; replaces ADR 0018 by ADR 0028)

The owner asked for it inside this task (TASK-40 is closed by it): nothing beyond Docker
on the host, so no native binary is ever built for Windows or macOS.

- **One dev image** `tools/docker/dev.Dockerfile`: `node:24.22.3-bookworm-slim` + pnpm
  10.15.0. No source baked in: the repo is bind-mounted at `/repo`; `node_modules` of
  the root and of every workspace package live in named volumes, built for Linux by a
  one-shot `setup` service (`pnpm install --frozen-lockfile`, the pnpm store in a volume).
  A test checks that every workspace package has its volume, so a new package cannot
  silently mix host and container modules.
- **`docker-compose.yml`** keeps the infrastructure and adds: `setup` (install, `.env`
  and the local session keys, the port check), `apps` (builds catalog and identity,
  runs both `db:migrate`, then `turbo run dev`: the four apps with the shared packages'
  watchers in one container, as on the host before; published on `127.0.0.1` only), and
  `tools` (profile `tools`) for every command: `docker compose run --rm tools pnpm test`.
  Compose sets the in-network URLs (`postgres-catalog:5432`, `http://catalog-service:3002`,
  …); `.env` keeps ports, passwords and keys.
- **Hot reload** by polling: bind mounts from a Windows or macOS host deliver no file
  events into the Linux container. TypeScript's watch (Nest, the shared packages) polls
  by `watchOptions` in `tsconfig.base.json` (TS 6 ignores the `TSC_WATCHFILE` variables);
  Next's dev server runs on webpack with `WATCHPACK_POLLING=500`, because Turbopack does
  not poll (`watchOptions.pollIntervalMs` had no effect); turbo must pass the variable
  through. Nest's restart needs `ps` (procps) in the image. Measured on Windows: a page
  edit in 2.1–2.4 s, a service restart in about 2.5 s.
- **Files the tools write come back to the host** (lockfile, migrations, reference
  screenshots, `prettier --write`): that is why the source is bind-mounted rather than
  synced into an image (`docker compose watch`).
- **Integration tests** (Testcontainers) run in `tools` with the host's Docker socket
  mounted and `TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal` (on Linux an
  `extra_hosts` entry `host-gateway` gives the name).
- **The port check** of `preflight.mjs` runs in `setup` against `host.docker.internal`,
  skipping ports this Compose project already publishes (asked over the Docker socket).
- **Visual tests** keep their own image and stack (`apps/web/e2e/compose.yaml`) and are
  started with `docker compose` from the host, as CI already does; `scripts/visual.mjs`
  (Node on the host) goes.
- **Passwords** (amends R-1): `crypto.argon2()` of Node 24 (in Node since 24.7, marked
  experimental) instead of `@node-rs/argon2`: the same argon2id and parameters, no
  dependency and no binary. The PHC string (`$argon2id$v=19$m=…,t=…,p=…$salt$hash`) is
  written and parsed by our own 40 lines, verified with `timingSafeEqual`.
- CI keeps running on the GitHub runner (Node 24 from `.nvmrc`, Docker there).
- **Weighed:** apps on the host (ADR 0018: what the owner no longer wants); `docker
  compose watch` (files written in the container never reach the host); a dev container
  per app with its own image (an image rebuild for every dependency change).
