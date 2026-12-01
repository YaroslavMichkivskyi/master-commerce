# Quickstart: validate identity

## Prerequisites
- `docker compose up` (README): `setup` adds a local key pair for access tokens to `.env`
  (`IDENTITY_JWT_PRIVATE_KEY`, `GATEWAY_JWT_PUBLIC_KEY`, never committed), identity-service
  runs its migrations, then starts on port 3003 behind the gateway on 3001.
- The local users: `docker compose run --rm tools pnpm datagen --scale 1k --seed demo --reset`
  (replaces the local catalog) writes `admin@master-commerce.test` / `local admin password`
  and three customers / `local customer password` (README).
- The commands are for a POSIX shell (Git Bash on Windows, any terminal on macOS /
  Linux). Copy the tokens and ids the answers print into the variables named.

```
A=http://localhost:3001/api/v1
J='content-type: application/json'
```

## Scenarios

1. **The API is documented (FR-050).** http://localhost:3001/docs lists `auth` (sign-up,
   sign-in, refresh, sign-out, public) and `me` (profile, password, addresses, "Auth:
   bearer"), each with its answers; http://localhost:3003/docs lists the same under
   `/auth/…` and `/me/…`.

2. **Sign up, then read the profile (US-1).**
   ```
   curl -s -X POST $A/auth/sign-up -H "$J" \
     -d '{"email":"Quick@Example.test","password":"a phrase of four words","name":"Quick Start"}'
   # 201: accessToken, refreshToken, user.email "quick@example.test", role "customer"
   # AT=<accessToken>  RT=<refreshToken>
   curl -si $A/me -H "Authorization: Bearer $AT"          # 200, ETag "1"
   curl -si $A/me                                          # 401, WWW-Authenticate: Bearer
   ```
   The same sign-up again answers `409`; a 7-character password `400` with `errors[]`
   naming `password`.

3. **A change needs the version read (US-3).**
   ```
   curl -si -X PATCH $A/me -H "$J" -H "Authorization: Bearer $AT" -d '{"name":"Q. Start"}'
   # 428
   curl -si -X PATCH $A/me -H "$J" -H "Authorization: Bearer $AT" -H 'If-Match: "1"' \
     -d '{"name":"Q. Start"}'                              # 200, ETag "2"
   ```
   Sending `If-Match: "1"` once more answers `412`.

4. **Addresses (US-4).**
   ```
   curl -s -X POST $A/me/addresses -H "$J" -H "Authorization: Bearer $AT" \
     -d '{"fullName":"Quick Start","phone":"+420601234567","country":"CZ","city":"Ostrava","postalCode":"702 00","line1":"Nádražní 12"}'
   # 201, isDefault true (the first one)
   curl -s $A/me/addresses -H "Authorization: Bearer $AT"
   ```
   `"country":"US"` answers `400` (EU only); the eleventh address `409`.

5. **Refresh rotation and reuse (US-2, ADR 0026).**
   ```
   curl -s -X POST $A/auth/refresh -H "$J" -d "{\"refreshToken\":\"$RT\"}"   # 200, a new pair
   # wait more than 30 seconds, then send the old $RT again:
   curl -s -X POST $A/auth/refresh -H "$J" -d "{\"refreshToken\":\"$RT\"}"   # 401
   ```
   The new refresh token from the first call now answers `401` too: the whole session
   (family) was revoked. Within 30 seconds the old one answers `200` once more (two tabs).

6. **The sign-in limit (FR-022).** Six sign-ins with a wrong password for one e-mail:
   the sixth answers `429` with `Retry-After`, the right password too, until the window
   (15 minutes) passes.
   ```
   for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w '%{http_code}\n' -X POST $A/auth/sign-in \
     -H "$J" -d '{"email":"quick@example.test","password":"wrong password"}'; done
   ```

7. **Roles on the admin API (US-5).**
   ```
   curl -s -X POST $A/auth/sign-in -H "$J" \
     -d '{"email":"jana@master-commerce.test","password":"local customer password"}'   # CT=<accessToken>
   curl -si $A/admin/catalog/brands -H "Authorization: Bearer $CT"                       # 403
   curl -s -X POST $A/auth/sign-in -H "$J" \
     -d '{"email":"admin@master-commerce.test","password":"local admin password"}'      # AD=<accessToken>
   curl -si $A/admin/catalog/brands -H "Authorization: Bearer $AD"                       # 200
   ```
   A customer becomes admin with
   `docker compose run --rm tools pnpm --filter identity-service user:role <email> admin`
   (and `customer` to take it back); the role is in the next access token.

8. **The shop, with and without JavaScript (FR-030–FR-033, ADR 0027).** In a browser:
   http://localhost:3000/account/addresses → sign-in with `next`; "Create an account"
   → sign-up → back on the addresses; add one; the profile; sign out → home. The same
   with JavaScript turned off (DevTools → "Disable JavaScript"): every form posts and the
   page comes back with its answer. DevTools → Application → Cookies shows `mc_at` and
   `mc_rt` as HttpOnly, SameSite Lax; catalog pages are the same for everyone (the
   header's "Account" link does not change).
