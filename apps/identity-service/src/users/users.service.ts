import { Inject, Injectable, PreconditionFailedException } from '@nestjs/common';
import type { Role } from '@master-commerce/dto';
import { and, eq, sql } from 'drizzle-orm';
import { DB, type Database } from '../db/database.js';
import type { Executor } from '../db/errors.js';
import { appUser } from '../db/schema.js';

// Users as an entity: the one place that reads and writes `app_user` (data-model.md).
// Sign-in, the account endpoints and the role command all go through it.

export type UserRow = typeof appUser.$inferSelect;

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async findById(id: string, db: Executor = this.db): Promise<UserRow | undefined> {
    const [row] = await db.select().from(appUser).where(eq(appUser.id, id));
    return row;
  }

  /** By the e-mail as stored: trimmed and lower-cased (the DTOs normalise it). */
  async findByEmail(email: string, db: Executor = this.db): Promise<UserRow | undefined> {
    const [row] = await db.select().from(appUser).where(eq(appUser.email, email));
    return row;
  }

  /**
   * A new `customer`, its own author (data-model.md, audit columns). A taken e-mail
   * raises the database's unique violation; the caller decides what it answers.
   */
  async create(user: NewUser, db: Executor = this.db): Promise<UserRow> {
    const { rows } = await db.execute<{ id: string }>(sql`SELECT uuid_v7() AS id`);
    const id = rows[0]!.id;
    const [row] = await db
      .insert(appUser)
      .values({ id, ...user, createdBy: id, updatedBy: id })
      .returning();
    return row!;
  }

  /**
   * Changes fields of a user, bumping the version (ADR 0022 §5). With `expected`, only
   * from that version: another one → `412`. `by` is who changed it, or null for the
   * operator command.
   */
  async update(
    id: string,
    values: Partial<Pick<UserRow, 'name' | 'passwordHash' | 'role'>>,
    by: string | null,
    expected?: number,
    db: Executor = this.db,
  ): Promise<UserRow | undefined> {
    const [row] = await db
      .update(appUser)
      .set({
        ...values,
        updatedBy: by,
        updatedAt: sql`now()`,
        version: sql`${appUser.version} + 1`,
      })
      .where(
        and(eq(appUser.id, id), expected === undefined ? undefined : eq(appUser.version, expected)),
      )
      .returning();
    if (row || expected === undefined) return row;
    const current = await this.findById(id, db);
    if (!current) return undefined;
    throw new PreconditionFailedException(
      `It has changed since you read it: its version is ${String(current.version)}, ` +
        `your change was based on ${String(expected)}`,
    );
  }

  /** The role of the user with this e-mail; `undefined` when there is none. */
  async setRole(email: string, role: Role, db: Executor = this.db): Promise<UserRow | undefined> {
    const user = await this.findByEmail(email, db);
    return user ? this.update(user.id, { role }, null, undefined, db) : undefined;
  }
}
