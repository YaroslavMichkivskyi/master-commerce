import { ConflictException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { conflictOnUnique, pgErrorCode } from './executor.js';
import { toPage } from './paging.js';

describe('toPage (FR-034)', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `id-${i}` }));

  it('points at the last item kept when there is more', () => {
    expect(toPage(rows(3), 2)).toEqual({ items: rows(2), nextCursor: 'id-1' });
  });

  it('has no cursor on the last page', () => {
    expect(toPage(rows(2), 2)).toEqual({ items: rows(2), nextCursor: null });
    expect(toPage([], 2)).toEqual({ items: [], nextCursor: null });
  });
});

describe('PostgreSQL errors', () => {
  const unique = Object.assign(new Error('duplicate key'), { code: '23505' });

  it('finds the code also inside a wrapped error', () => {
    expect(pgErrorCode(new Error('query failed', { cause: unique }))).toBe('23505');
    expect(pgErrorCode(new Error('plain'))).toBeUndefined();
  });

  it('turns a unique violation into 409 and lets other errors through', async () => {
    await expect(conflictOnUnique(() => Promise.reject(unique), 'taken')).rejects.toThrow(
      ConflictException,
    );
    const sku = new Error('query failed', {
      cause: Object.assign(new Error('duplicate key'), { code: '23505', constraint: 'sku_live' }),
    });
    await expect(
      conflictOnUnique(
        () => Promise.reject(sku),
        (c) => `taken: ${String(c)}`,
      ),
    ).rejects.toThrow('taken: sku_live');
    const other = new Error('connection lost');
    await expect(conflictOnUnique(() => Promise.reject(other), 'taken')).rejects.toBe(other);
  });
});
