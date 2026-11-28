import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// Tables and the rules the database holds by itself (specs/007-identity/data-model.md,
// ADR 0022 §7). Rules that read other rows (the address limit, one default) live in
// the service.

const live = sql`deleted_at IS NULL`;

/** The EU member states, ISO 3166-1 alpha-2 (spec FR-015). */
export const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
] as const; // prettier-ignore

export const ROLES = ['customer', 'admin'] as const;

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/** UUIDv7 made by the database (ADR 0022 §1). */
const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`uuid_v7()`);

const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  createdBy: uuid('created_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
  version: integer('version').notNull().default(1),
});

/** A text column stored trimmed, `min`–`max` characters. */
const trimmed = (table: string, column: string, min: number, max: number) => [
  check(`${table}_${column}_length`, sql.raw(`char_length(${column}) BETWEEN ${min} AND ${max}`)),
  check(`${table}_${column}_trimmed`, sql.raw(`${column} = btrim(${column})`)),
];

const quoted = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

export const appUser = pgTable(
  // `user` is a reserved word in PostgreSQL.
  'app_user',
  {
    id: id(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').notNull().default('customer'),
    ...timestamps(),
  },
  () => [
    // No soft delete of users in the MVP (no account deletion), so a plain unique index.
    uniqueIndex('app_user_email_unique').on(sql`email`),
    check(
      'app_user_email_format',
      sql`email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'`,
    ),
    ...trimmed('app_user', 'name', 1, 100),
    check('app_user_password_hash_argon2id', sql`password_hash LIKE '$argon2id$%'`),
    check('app_user_role', sql.raw(`role IN (${quoted(ROLES)})`)),
    check('app_user_version_positive', sql`version > 0`),
  ],
);

export const refreshToken = pgTable(
  'refresh_token',
  {
    id: id(),
    userId: uuid('user_id').notNull(),
    familyId: uuid('family_id').notNull(),
    tokenHash: bytea('token_hash').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({ columns: [t.userId], foreignColumns: [appUser.id] }).onDelete('restrict'),
    uniqueIndex('refresh_token_hash_unique').on(t.tokenHash),
    index('refresh_token_family_open')
      .on(t.familyId)
      .where(sql`revoked_at IS NULL`),
    index('refresh_token_user_open')
      .on(t.userId)
      .where(sql`revoked_at IS NULL`),
    check('refresh_token_hash_sha256', sql`octet_length(token_hash) = 32`),
    check('refresh_token_expires_after_issue', sql`expires_at > issued_at`),
    check('refresh_token_used_after_issue', sql`used_at IS NULL OR used_at >= issued_at`),
  ],
);

export const address = pgTable(
  'address',
  {
    id: id(),
    userId: uuid('user_id').notNull(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    country: text('country').notNull(),
    city: text('city').notNull(),
    postalCode: text('postal_code').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    isDefault: boolean('is_default').notNull().default(false),
    ...timestamps(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: uuid('deleted_by'),
  },
  (t) => [
    foreignKey({ columns: [t.userId], foreignColumns: [appUser.id] }).onDelete('restrict'),
    uniqueIndex('address_one_default')
      .on(t.userId)
      .where(sql`is_default AND deleted_at IS NULL`),
    index('address_user_live').on(t.userId, t.id).where(live),
    ...trimmed('address', 'full_name', 1, 100),
    check('address_phone_e164', sql`phone ~ '^\\+[1-9][0-9]{6,14}$'`),
    check('address_country_eu', sql.raw(`country IN (${quoted(EU_COUNTRIES)})`)),
    ...trimmed('address', 'city', 1, 100),
    check('address_postal_code_format', sql`postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$'`),
    ...trimmed('address', 'line1', 1, 200),
    check(
      'address_line2',
      sql`line2 IS NULL OR (char_length(line2) BETWEEN 1 AND 200 AND line2 = btrim(line2))`,
    ),
    check('address_deleted_not_default', sql`deleted_at IS NULL OR NOT is_default`),
    check('address_version_positive', sql`version > 0`),
    check('address_deleted_by_needs_deleted_at', sql`deleted_at IS NOT NULL OR deleted_by IS NULL`),
  ],
);
