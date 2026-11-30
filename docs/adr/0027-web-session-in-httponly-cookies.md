# 0027. The web session lives in httpOnly cookies set by the Next.js server; forms are server actions

- Status: proposed
- Date: 2026-11-28
- Deciders: project owner

## Context and problem statement

TASK-7 (`specs/007-identity/`, research R-6) gives the web app sign-up, sign-in and
account pages. The web guidelines require every page to work without JavaScript and
catalog pages to be one cached HTML for everyone (`docs/web-guidelines.md`, ADR 0025).
The tokens of ADR 0026 must be kept somewhere the browser sends them on its own, where
an injected script cannot read them, and renewed when the access token runs out. The
cart (TASK-9), checkout (TASK-10) and admin panel (TASK-12) will use the same session.

## Considered options

- Tokens in `localStorage`, sent by client JavaScript
- Auth.js (NextAuth) on top of our identity API
- Our own cookies set by the Next.js server, forms as server actions, renewal in
  `proxy.ts`

## Decision

**Our own httpOnly cookies, handled only on the server.**

- `mc_at` (access token, 15 minutes) and `mc_rt` (refresh token, 30 days): `HttpOnly`,
  `SameSite=Lax`, `Path=/`, `Secure` when `SITE_URL` is `https`. Browser scripts never
  see a token.
- Every form that changes state is a server action: without JavaScript it is a plain
  post that re-renders the page with the result; with JavaScript it runs without a
  reload. Next.js accepts actions only from the shop's own origin, and `SameSite=Lax`
  keeps the cookies off cross-site posts — together they answer cross-site request
  forgery.
- `proxy.ts` runs only for `/account/…`, `/sign-in` and `/sign-up` (and later the pages
  that need a session): no access cookie but a refresh cookie → it renews both through
  the gateway; an account page without a session → redirect to `/sign-in?next=<path>`,
  `next` accepted only as a path of the shop. Whether a signed-in visitor skips sign-in
  is decided by the page, which asks identity: a cookie alone (a token of old keys) would
  loop between sign-in and the account.
- Catalog pages never read a cookie; the header shows the same "Account" link to
  everyone.
- The web server forwards the visitor's address to the gateway in `X-Forwarded-For`,
  so the sign-in limit counts visitors, not the web server. Next.js sets the header from
  the socket only when it is absent, so in production the web app must sit behind a
  proxy that appends the real address (TASK-19, TASK-34); otherwise a visitor could
  name any address of their own.

Why not `localStorage`: any injected script could read the tokens, and nothing would
work without JavaScript. Why not Auth.js: a second session layer with its own cookies
and callbacks over tokens our identity already issues and rotates.

## Consequences

- Session-aware parts of a page (a cart badge, "Hello, name" in the header) cannot be
  rendered into cached catalog HTML; when the cart comes (TASK-9) they are a small
  per-request island or a client fetch — decided there.
- Renewal happens only in `proxy.ts`; a server component cannot set cookies, so a page
  outside its matcher sees an expired session as signed out.
- Next.js server actions and `proxy.ts` become part of the web app's rules
  (`docs/web-guidelines.md`).
