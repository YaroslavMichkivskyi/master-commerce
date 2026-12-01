import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import {
  ADDRESSES_MAX,
  type AddressDto,
  type CreateAddressDto,
  type EuCountry,
  type UpdateAddressDto,
} from '@master-commerce/dto';
import { and, count, desc, eq, isNull, sql } from 'drizzle-orm';
import { DB, type Database } from '../db/database.js';
import type { Executor } from '../db/errors.js';
import { address, appUser } from '../db/schema.js';

// Delivery addresses of the signed-in user (spec FR-015, FR-016, US-4; data-model.md).
// The rules that read other rows — at most 10, exactly one default while any exist — are
// checked in one transaction holding the user's row (ADR 0022 §7); the partial unique
// index keeps "at most one default" whatever happens.

type AddressRow = typeof address.$inferSelect;

const live = isNull(address.deletedAt);

function toAddressDto(row: AddressRow): AddressDto {
  return {
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    country: row.country as EuCountry,
    city: row.city,
    postalCode: row.postalCode,
    line1: row.line1,
    line2: row.line2,
    isDefault: row.isDefault,
    version: row.version,
  };
}

@Injectable()
export class AddressesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** The default first, then the newest (contracts/http.md). */
  async list(userId: string): Promise<AddressDto[]> {
    const rows = await this.db
      .select()
      .from(address)
      .where(and(eq(address.userId, userId), live))
      .orderBy(desc(address.isDefault), desc(address.id));
    return rows.map(toAddressDto);
  }

  /** The first address is the default; `isDefault: true` takes it from another. */
  create(userId: string, input: CreateAddressDto): Promise<AddressDto> {
    return this.db.transaction(async (tx) => {
      await lockUser(tx, userId);
      const [existing] = await tx
        .select({ n: count() })
        .from(address)
        .where(and(eq(address.userId, userId), live));
      const n = existing?.n ?? 0;
      if (n >= ADDRESSES_MAX) {
        throw new ConflictException(
          `An account keeps at most ${String(ADDRESSES_MAX)} addresses; delete one first`,
        );
      }
      const isDefault = n === 0 || input.isDefault === true;
      if (isDefault) await clearDefault(tx, userId, userId);
      const [row] = await tx
        .insert(address)
        .values({
          userId,
          fullName: input.fullName,
          phone: input.phone,
          country: input.country,
          city: input.city,
          postalCode: input.postalCode,
          line1: input.line1,
          line2: input.line2 ?? null,
          isDefault,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning();
      return toAddressDto(row!);
    });
  }

  /** Changes fields; `isDefault: true` makes it the default (ADR 0022 §5: If-Match). */
  update(
    userId: string,
    id: string,
    expected: number,
    input: UpdateAddressDto,
  ): Promise<AddressDto> {
    return this.db.transaction(async (tx) => {
      await lockUser(tx, userId);
      const current = await this.findOwn(tx, userId, id, expected);
      const { isDefault, ...fields } = input;
      if (isDefault === true && !current.isDefault) await clearDefault(tx, userId, userId);
      const [row] = await tx
        .update(address)
        .set({
          ...fields,
          ...(isDefault === true ? { isDefault: true } : {}),
          updatedBy: userId,
          updatedAt: sql`now()`,
          version: sql`${address.version} + 1`,
        })
        .where(eq(address.id, id))
        .returning();
      return toAddressDto(row!);
    });
  }

  /** Soft delete; the default moves to the newest remaining address (spec US-4). */
  remove(userId: string, id: string, expected: number): Promise<void> {
    return this.db.transaction(async (tx) => {
      await lockUser(tx, userId);
      const current = await this.findOwn(tx, userId, id, expected);
      await tx
        .update(address)
        .set({
          isDefault: false,
          deletedAt: sql`now()`,
          deletedBy: userId,
          updatedBy: userId,
          updatedAt: sql`now()`,
          version: sql`${address.version} + 1`,
        })
        .where(eq(address.id, id));
      if (!current.isDefault) return;
      const [newest] = await tx
        .select({ id: address.id })
        .from(address)
        .where(and(eq(address.userId, userId), live))
        .orderBy(desc(address.id))
        .limit(1);
      if (newest) {
        await tx
          .update(address)
          .set({
            isDefault: true,
            updatedBy: userId,
            updatedAt: sql`now()`,
            version: sql`${address.version} + 1`,
          })
          .where(eq(address.id, newest.id));
      }
    });
  }

  /**
   * The user's live address at the version the change is based on. Another user's
   * address answers as a missing one (spec FR-016): its existence is not told.
   */
  private async findOwn(
    tx: Executor,
    userId: string,
    id: string,
    expected: number,
  ): Promise<AddressRow> {
    const [row] = await tx
      .select()
      .from(address)
      .where(and(eq(address.id, id), eq(address.userId, userId), live));
    if (!row) throw new NotFoundException(`Address ${id} does not exist`);
    if (row.version !== expected) {
      throw new PreconditionFailedException(
        `Address ${id} has changed since you read it: its version is ` +
          `${String(row.version)}, your change was based on ${String(expected)}`,
      );
    }
    return row;
  }
}

/**
 * Serialises the address changes of one user: the count, the default and the writes
 * happen as one step (ADR 0022 §7).
 */
async function lockUser(tx: Executor, userId: string): Promise<void> {
  await tx.select({ id: appUser.id }).from(appUser).where(eq(appUser.id, userId)).for('update');
}

/** The current default is no longer one, before another becomes it. */
async function clearDefault(tx: Executor, userId: string, by: string): Promise<void> {
  await tx
    .update(address)
    .set({
      isDefault: false,
      updatedBy: by,
      updatedAt: sql`now()`,
      version: sql`${address.version} + 1`,
    })
    .where(and(eq(address.userId, userId), live, eq(address.isDefault, true)));
}
