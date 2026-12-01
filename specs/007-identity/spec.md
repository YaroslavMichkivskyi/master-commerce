# Feature Specification: Identity

**Feature Branch**: `task-7`
**Spec folder**: `specs/007-identity/`
**Task**: TASK-7 — `backlog/tasks/task-7 - Identity-sign-up-sign-in-JWT-roles-addresses.md`
**Mode**: speckit-full
**Status**: Approved (2026-11-28)
**Created**: 2026-11-28
**Input**: "Identity: sign-up, sign-in, JWT, roles, addresses"

---

## Scope

The shop gets accounts. A visitor signs up with an e-mail and a password, signs in and
out, sees and edits their profile, changes their password and keeps a book of delivery
addresses for the checkout of TASK-10. Every account has a role: `customer`, or `admin`
for the shop's staff; the catalog admin API of TASK-4 becomes reachable only with the
`admin` role. Sessions use a short-lived access token and a long-lived refresh token
that is replaced on every use and can be revoked; a revoked one never works again.
Sign-in is limited against password guessing. Touches: a new identity-service with its
own database, api-gateway (identity API, token check, roles on routes, sign-in limit),
web (sign-up, sign-in, sign-out, account pages), shared DTOs.

---

## User Scenarios

### US-1 — Sign up and see the profile
A visitor creates an account to order and to keep addresses.

**Acceptance**
- Given a new e-mail and a valid password, when the visitor signs up, then the account
  exists with the role `customer`, the visitor is signed in and lands on their profile
  showing their name and e-mail. *(TASK-7 AC #1)*
- Given an e-mail that already has an account (in any letter case), when someone signs
  up with it, then sign-up is refused with a message that does not say more than
  "this e-mail cannot be used", and no second account appears.
- Given a password that breaks the rules (FR-003), then sign-up is refused and the form
  says which rule, keeping what was typed except the password.

### US-2 — Sign in and out
**Acceptance**
- Given an account, when its owner signs in with the right e-mail and password, then
  they are signed in and see their profile. *(TASK-7 AC #1)*
- Given a wrong e-mail or a wrong password, then the answer is the same for both
  ("e-mail or password is wrong") and takes about the same time.
- Given a signed-in customer, when they sign out, then the session ends: its refresh
  token is revoked and the account pages ask to sign in again.
- Given a signed-in customer whose access token has expired, when they open an account
  page, then the session is renewed without asking for the password.

### US-3 — A revoked session stays revoked
**Acceptance**
- Given a refresh token revoked by sign-out, or used (and so replaced) more than 30
  seconds ago, when it is presented again, then it is refused. *(TASK-7 AC #3)*
- Given the token just replaced, when it is presented again within 30 seconds (a
  second tab, an answer lost on the way), then it answers a new pair instead of
  signing the customer out.
- Given such a reuse, then every session that grew from the same sign-in is revoked
  too, because the token may have been stolen.
- Given a password change, then every other session of the account is revoked.

### US-4 — Keep delivery addresses
A customer saves the addresses they deliver to, so the checkout can offer them.

**Acceptance**
- Given a signed-in customer, then they can add, edit and delete addresses and mark one
  as the default; the first address added becomes the default.
- Given the default address is deleted, then the most recently added remaining one
  becomes the default.
- Given an address with a missing or malformed field, then it is refused and the form
  names the field.
- Given another customer's address id, then reading, changing or deleting it answers
  "not found".

### US-5 — Only staff reach the admin API
**Acceptance**
- Given a request to the catalog admin API with no token or an invalid or expired one,
  then the answer is `401`.
- Given a request with a valid token of a `customer`, then the answer is `403`.
  *(TASK-7 AC #2)*
- Given a valid token of an `admin`, then the request reaches the catalog as before.
- Given the public catalog API and storefront pages, then they stay open to everyone,
  signed in or not.

### US-6 — Password guessing is slowed down
**Acceptance**
- Given repeated failed sign-ins for one e-mail from one client, when the limit
  (FR-022) is reached, then further attempts are refused with `429` and the time to
  wait, until the window passes, even with the right password.

### Edge Cases
- E-mail with surrounding spaces or capitals → stored trimmed and lower-cased; signs in
  with any letter case.
- A token signed by someone else, malformed, or carrying an unknown role → `401`, never
  a `500`.
- The `admin` role taken back while a session is open → the next refresh issues a
  `customer` token; the current access token keeps its role until it expires (at most
  15 minutes, FR-011).
- Identity unavailable → sign-up / sign-in pages say so (the form's answer stays `200`:
  a server action sets no status; the gateway itself answers `503`); catalog pages are
  unaffected; the admin API keeps checking tokens it already can verify.
- An account page opened without a session → redirect to sign-in, then back to that
  page after signing in (only to pages of the shop itself).
- Two refreshes of one token at the same moment (two tabs) → both get a new pair
  within the 30-second grace (FR-012); the same token presented after it → a reuse
  (US-3).

---

## Functional Requirements

### Accounts
- **FR-001** Identity MUST let a visitor sign up with an e-mail, a password and a name;
  the account gets the role `customer`. E-mails are unique regardless of letter case
  and stored trimmed and lower-cased.
- **FR-002** Passwords MUST be stored only as a slow, salted, memory-hard hash; never in
  logs, answers or events.
- **FR-003** A password MUST be 8 to 128 characters long and must not equal the
  e-mail; no other composition rules.
- **FR-004** A signed-in user MUST be able to read their profile (name, e-mail, role,
  when the account was created), change their name, and change their password by
  giving the current one.
- **FR-005** An `admin` account MUST be created only by an operator command of
  identity-service (or the data generator for local data), never through sign-up; the
  command can also grant or take back the role.

### Sessions
- **FR-010** Sign-in with the right e-mail and password MUST answer an access token and
  a refresh token; a wrong e-mail and a wrong password MUST answer the same `401` in
  about the same time.
- **FR-011** The access token MUST carry the user id and role, be verifiable by the
  gateway without calling identity, and live 15 minutes.
- **FR-012** A refresh token MUST be usable once: using it answers a new access token
  and a new refresh token and retires the old one. It lives 30 days from its own issue.
  For 30 seconds after its use, the most recently retired token of a sign-in MAY be
  used again and answers another new pair (two tabs, a lost answer). Presenting any
  other retired token, or a revoked one, MUST be refused and MUST revoke every token of
  the same sign-in.
- **FR-013** Sign-out MUST revoke the session's refresh token; a password change MUST
  revoke all other sessions of the account.
- **FR-014** Refresh tokens MUST be stored only as hashes; a leaked database alone does
  not give working tokens.

### Addresses
- **FR-015** A signed-in user MUST be able to list, add, edit and delete their delivery
  addresses and mark one as the default; at most 10 per account. An address holds: full
  name, phone, country (EU member states), city, postal code, street line 1, optional
  line 2. Exactly one address is the default while any exist (US-4).
- **FR-016** A user MUST only ever see and change their own addresses; anyone else's
  answers `404`.

### Gateway
- **FR-020** The gateway MUST expose the identity API under `/api/v1/auth/…`
  (sign-up, sign-in, refresh, sign-out) and `/api/v1/me/…` (profile, password,
  addresses), documented in its OpenAPI with their auth requirement, forwarded as
  ADR 0021 describes.
- **FR-021** The gateway MUST verify the access token of every request that carries
  one, and require: a valid token for `/api/v1/me/…`, the `admin` role for
  `/api/v1/admin/…`. No token or a bad one → `401`; a wrong role → `403`; both as
  problem responses. The public catalog API stays open. Services receive the verified
  user id and role from the gateway and trust only that.
- **FR-022** The gateway MUST refuse sign-in with `429` and `Retry-After` after 5 failed
  attempts for one e-mail from one client address within 15 minutes, and after 50
  attempts of any kind from one client address within 15 minutes. Counters are per
  gateway instance (shared counters — TASK-25).
- **FR-023** The catalog admin API MUST record the signed-in admin as `created_by`,
  `updated_by` and `deleted_by` of what they change (ADR 0022 §4), from the user the
  gateway passes on.

### Web
- **FR-030** The web app MUST have pages for sign-up (`/sign-up`), sign-in
  (`/sign-in`), the profile (`/account`), the password (`/account/password`) and the
  addresses (`/account/addresses`), and a sign-out action; every form works without
  JavaScript.
- **FR-031** The session MUST live in cookies the browser's scripts cannot read, sent
  only over HTTPS outside local development and only to the shop itself; the web app
  renews the access token with the refresh token when needed (US-2).
- **FR-032** Account pages MUST be rendered per request, never cached, marked
  `noindex`, and redirect to sign-in without a session, returning to the requested page
  afterwards (only paths of the shop).
- **FR-033** Catalog pages MUST stay one HTML for everyone (`docs/web-guidelines.md`):
  the header shows the same "Account" link to every visitor; no catalog page reads the
  session.
- **FR-034** Every form that changes state MUST be protected against cross-site
  request forgery.

### Development stack (owner, 2026-11-28; TASK-40 done here)
- **FR-050** `docker compose up` MUST start the infrastructure and every app (web,
  api-gateway, catalog-service, identity-service) with the migrations applied; the shop
  answers on `localhost:3000`. Nothing but Docker is needed on the host.
- **FR-051** A change to a file under `apps/*`, `packages/*` or `shared/*` MUST show in
  the running app without a restart, within 3 seconds on Windows.
- **FR-052** Install, build, lint, typecheck, unit, integration and visual tests MUST run
  in containers by commands listed in the README.
- **FR-053** Files the tools write (lockfile, migrations, screenshots, formatting) MUST
  land in the working tree on the host.

### Non-functional
- **NFR-001** Sign-in answers within 500 ms at the 95th percentile on the local stack
  (the password hash dominates it); verifying a token adds under 5 ms to a gateway
  request.
- **NFR-002** No password, token or hash appears in logs, metrics or error answers.

### Key Entities
- **User** — id, e-mail (unique), name, password hash, role (`customer` / `admin`),
  created / updated time.
- **Refresh token** — hash, user, the sign-in it belongs to, issued / expires time,
  retired or revoked time.
- **Address** — owner, fields of FR-015, default flag.

---

## Out of Scope
- E-mail confirmation, password reset by e-mail and the welcome e-mail
  (`user.registered`) — need e-mail delivery and events: TASK-8, TASK-17.
- Shared sign-in counters across gateway instances, limits on other routes — TASK-25.
- The admin panel and its pages — TASK-12; this task only guards the admin API.
- Cart merge on sign-in — TASK-9.
- Sign-in with Google / other providers, two-factor authentication, account deletion,
  a list of open sessions — not in the MVP.

## Explicitly Not Restated Here
- Problem responses, correlation ids, health, metrics, OpenAPI for every endpoint —
  TASK-3, ADR 0014, ADR 0020.
- Gateway forwarding of a service's API — ADR 0021; database conventions — ADR 0022.
- Rendering, caching and the no-JavaScript rule of the web app — `docs/web-guidelines.md`,
  ADR 0025.

## Assumptions
- One language, English; one shop, no multi-tenant accounts.
- Lifetimes: access token 15 minutes, refresh token 30 days (FR-011, FR-012).
- Delivery inside the EU only, so the country list is the EU member states.
- Local data: the data generator creates one admin and a few customers with known
  passwords, documented in the README for local use only.

## Clarifications

### Session 2026-11-28
- Q: Where does the web app keep the session? → A: in cookies set by the web server
  that the browser's scripts cannot read; forms post to the server and work without
  JavaScript (FR-031, FR-030).
- Q: Password reset in this task? → A: no — it needs e-mail delivery; TASK-17
  (Out of Scope).
- Q: Password rules? → A: 8 to 128 characters, not equal to the e-mail, no composition
  rules (FR-003).
- Q: Addresses? → A: EU member states only, at most 10 per account (FR-015).
- Q: A just-used refresh token presented again (two tabs)? → A: as the large identity
  providers do — a 30-second grace for the most recently retired token only (Okta's
  default grace, WorkOS's replay window; Auth0 allows only the latest retired token);
  anything else is a reuse (FR-012).
- Q: Fill the catalog's `*_by` audit columns now? → A: yes, in this task (FR-023).
- Q: Install tools on the host, or containers? → A: nothing beyond Docker on the host;
  the whole dev stack moves into Docker in this task, TASK-40 is closed by it
  (FR-050…FR-053); passwords use Node's own argon2, no native package.

---

## Review & Acceptance Checklist
- [x] No implementation details (languages, frameworks, APIs) in requirements
- [x] Every requirement is testable and unambiguous; IDs are stable
- [x] Every US has Given / then acceptance; edge cases listed
- [x] Scope is bounded; Out of Scope names the owning task where relevant
- [x] Matches the backlog task's acceptance criteria (AC #1 → US-1, US-2; AC #2 → US-5, FR-021; AC #3 → US-3, FR-012)
- [x] No speculative features or extension points (mvp-plan.md §2)
- [x] Every new / changed endpoint is listed — identity API (FR-001…FR-016), its gateway routes and guards (FR-020, FR-021)
- [x] No `[NEEDS CLARIFICATION]` markers remain
