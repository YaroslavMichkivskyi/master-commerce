# Data model: Identity

The identity database (`postgres-identity`, ADR 0003), new. Conventions of ADR 0022:
`uuid_v7()` ids, audit columns, `version` with `If-Match`, soft delete, two roles.

## `app_user`

| Column | Type and rules |
|---|---|
| `id` | `uuid` PK DEFAULT `uuid_v7()` |
| `email` | `text` NOT NULL, `CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%')` |
| `name` | `text` NOT NULL, `CHECK (length(btrim(name)) BETWEEN 1 AND 100)` |
| `password_hash` | `text` NOT NULL — the argon2id PHC string (research R-1) |
| `role` | `text` NOT NULL DEFAULT `'customer'`, `CHECK (role IN ('customer', 'admin'))` |
| `version` | `integer` NOT NULL DEFAULT 1 |
| `created_at`, `updated_at` | `timestamptz` NOT NULL DEFAULT `now()` |
| `created_by`, `updated_by` | `uuid` NULL — the user themself, or null for the operator command |

- `UNIQUE (email)` — no soft delete of users in the MVP (no account deletion).
- `user` is a reserved word in PostgreSQL, hence `app_user`.

## `refresh_token`

| Column | Type and rules |
|---|---|
| `id` | `uuid` PK DEFAULT `uuid_v7()` |
| `user_id` | `uuid` NOT NULL FK → `app_user` |
| `family_id` | `uuid` NOT NULL — one per sign-in (research R-3) |
| `token_hash` | `bytea` NOT NULL UNIQUE, `CHECK (length(token_hash) = 32)` — SHA-256 |
| `issued_at` | `timestamptz` NOT NULL DEFAULT `now()` |
| `expires_at` | `timestamptz` NOT NULL, `CHECK (expires_at > issued_at)` |
| `used_at`, `revoked_at` | `timestamptz` NULL |

- Index `(family_id) WHERE revoked_at IS NULL` — revoking a family;
  `(user_id) WHERE revoked_at IS NULL` — revoking a user's other sessions.
- Not an entity of ADR 0022 §4–5: no audit columns, no version; rows only change by the
  statements of R-3.

## `address`

| Column | Type and rules |
|---|---|
| `id` | `uuid` PK DEFAULT `uuid_v7()` |
| `user_id` | `uuid` NOT NULL FK → `app_user` |
| `full_name` | `text` NOT NULL, 1–100 characters |
| `phone` | `text` NOT NULL, `CHECK (phone ~ '^\+[1-9][0-9]{6,14}$')` (E.164) |
| `country` | `char(2)` NOT NULL, `CHECK` in the 27 EU member-state codes (ISO 3166-1 alpha-2) |
| `city` | `text` NOT NULL, 1–100 |
| `postal_code` | `text` NOT NULL, `CHECK (postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$')` |
| `line1` | `text` NOT NULL, 1–200 |
| `line2` | `text` NULL, up to 200 |
| `is_default` | `boolean` NOT NULL DEFAULT false |
| `version`, `created_*`, `updated_*`, `deleted_at`, `deleted_by` | ADR 0022 §3–5 |

- `UNIQUE (user_id) WHERE is_default AND deleted_at IS NULL` — at most one default.
- Index `(user_id, id) WHERE deleted_at IS NULL` — the user's list.
- The limit of 10 and "exactly one default while any exist" read other rows → the
  service checks them in one transaction holding `SELECT … FROM app_user WHERE id = $1
  FOR UPDATE` (ADR 0022 §7).

## Roles (ADR 0022 §9)

- `identity` — owner; runs `db:migrate` and the `user:role` command.
- `identity_app` — `SELECT, INSERT, UPDATE` on the three tables, `EXECUTE` on
  `uuid_v7()`, `statement_timeout = 5s`, a connection limit; no `DELETE`.

## Migrations
`0000_init` (`uuid_v7()`), `0001_app_role`, `0002_identity` (the tables) — the same
layout as catalog-service's first migrations.
