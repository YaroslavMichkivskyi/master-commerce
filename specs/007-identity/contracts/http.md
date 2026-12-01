# HTTP contracts: Identity

Review copy of what the code must produce; both OpenAPI documents are generated from
code (ADR 0014). Errors are problem responses (TASK-3); `400` names every invalid field
in `errors[]`.

## Paths
- identity-service: `/auth/…`, `/me/…`.
- api-gateway: `/api/v1/auth/…`, `/api/v1/me/…` — the same paths after the prefix
  (ADR 0021). `/api/v1/me/…` needs a valid access token; the gateway passes the user to
  identity as `X-User-Id` / `X-User-Role` (research R-4).

## Auth (public)

| Method and path | Body | Answers |
|---|---|---|
| `POST /auth/sign-up` | `{ email, password, name }` | `201` session (below); `400`; `409` "this e-mail cannot be used" |
| `POST /auth/sign-in` | `{ email, password }` | `200` session; `400`; `401` "e-mail or password is wrong"; gateway: `429` + `Retry-After` (FR-022) |
| `POST /auth/refresh` | `{ refreshToken }` | `200` session (new pair), also for the latest used token within 30 s; `401` unknown, expired, used earlier or revoked (a used / revoked one also revokes its family) |
| `POST /auth/sign-out` | `{ refreshToken }` | `204` always (an unknown token is no error) |

Session: `{ accessToken, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt,
user: { id, email, name, role } }`.

## Me (signed in)

| Method and path | Answers |
|---|---|
| `GET /me` | `200` `{ id, email, name, role, createdAt, version }` + `ETag` |
| `PATCH /me` `{ name }` + `If-Match` | `200` profile; `400`; `412`; `428` |
| `PUT /me/password` `{ currentPassword, newPassword, refreshToken }` | `204`, every other session revoked; `400` (rules, or `currentPassword` wrong — as a field error) |
| `GET /me/addresses` | `200` `{ items: [address] }`, default first, then newest |
| `POST /me/addresses` `{ fullName, phone, country, city, postalCode, line1, line2?, isDefault? }` | `201` address + `ETag`; `400`; `409` at the limit of 10 |
| `PATCH /me/addresses/{id}` (any fields, `isDefault: true`) + `If-Match` | `200` address; `400`; `404`; `412`; `428` |
| `DELETE /me/addresses/{id}` + `If-Match` | `204` (soft delete; the default moves, US-4); `404`; `412`; `428` |

Address: the body fields + `id`, `isDefault`, `version`. `isDefault: false` on the
default is refused with `400` (choose another default instead).

## Guarded routes in the gateway

| Routes | Needs | Without |
|---|---|---|
| `/api/v1/catalog/…` (storefront, categories) | nothing | — |
| `/api/v1/auth/…` | nothing | — |
| `/api/v1/me/…` | a valid access token | `401` + `WWW-Authenticate: Bearer` |
| `/api/v1/admin/…` | a valid access token with `role: admin` | `401`; a customer → `403` |

## Web addresses

| Address | What |
|---|---|
| `/sign-up`, `/sign-in?next=` | forms; a signed-in visitor is sent to `/account` |
| `/account` | profile: name (editable), e-mail, member since; sign-out button |
| `/account/password` | change password |
| `/account/addresses` | list, add, edit, delete, make default |

All of them: rendered per request, `noindex`, disallowed in `robots.txt`.
