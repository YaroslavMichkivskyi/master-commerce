import { NotFoundException, PreconditionFailedException } from '@nestjs/common';
import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import type { PgColumn, PgTable, PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { actorId } from './audit.js';
import type { Executor } from './executor.js';

/** A table with the common columns of an entity. */
export type VersionedTable = PgTable & {
  id: PgColumn;
  version: PgColumn;
  updatedAt: PgColumn;
  updatedBy: PgColumn;
  deletedAt: PgColumn;
  deletedBy: PgColumn;
};

/**
 * `UPDATE … WHERE id = $id AND version = $expected`, bumping the version and the update
 * time in the same statement (research R-4), and recording who made the change: the
 * acting admin as `updated_by`, and as `deleted_by` of a delete (TASK-7 FR-023). No row → `404` when the entity is not
 * there (in the given state), `412` when it is there with another version.
 */
export async function updateVersioned<T extends VersionedTable>(
  db: Executor,
  table: T,
  what: string,
  id: string,
  expected: number,
  values: PgUpdateSetSource<T>,
  state: 'live' | 'deleted' = 'live',
): Promise<T['$inferSelect']> {
  const inState = state === 'live' ? isNull(table.deletedAt) : isNotNull(table.deletedAt);
  const by = actorId();
  const deleting = 'deletedAt' in values && values.deletedAt !== null;
  const set = {
    ...values,
    ...(deleting ? { deletedBy: by } : {}),
    version: sql`${table.version} + 1`,
    updatedAt: sql`now()`,
    updatedBy: by,
  } as PgUpdateSetSource<T>;
  const rows = (await db
    .update(table)
    .set(set)
    .where(and(eq(table.id, id), eq(table.version, expected), inState))
    .returning()) as T['$inferSelect'][];
  if (rows[0]) return rows[0];

  const source: PgTable = table; // the generic T is too wide for from()'s typing
  const current = await db
    .select({ version: table.version })
    .from(source)
    .where(and(eq(table.id, id), inState));
  if (!current[0]) {
    throw new NotFoundException(
      state === 'live' ? `${what} ${id} does not exist` : `${what} ${id} is not deleted`,
    );
  }
  throw new PreconditionFailedException(
    `${what} ${id} has changed since you read it: its version is ` +
      `${String(current[0].version)}, your change was based on ${expected}`,
  );
}
