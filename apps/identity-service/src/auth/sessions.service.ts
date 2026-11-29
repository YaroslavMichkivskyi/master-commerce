import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { Role, SessionDto, SignInDto, SignUpDto } from '@master-commerce/dto';
import { and, desc, eq, gt, isNotNull, isNull, ne } from 'drizzle-orm';
import { DB, type Database } from '../db/database.js';
import { type Executor, pgErrorCode, UNIQUE_VIOLATION } from '../db/errors.js';
import { refreshToken } from '../db/schema.js';
import { type UserRow, UsersService } from '../users/users.service.js';
import { Clock } from './clock.js';
import { Passwords } from './passwords.js';
import {
  AccessTokenSigner,
  newRefreshToken,
  REFRESH_GRACE_SECONDS,
  refreshTokenHash,
} from './tokens.js';

// Sign-up, sign-in, refresh, sign-out (spec FR-001, FR-010…FR-014; research R-1…R-3).

/** The same answer for a wrong e-mail and a wrong password (spec FR-010). */
export const WRONG_CREDENTIALS = 'E-mail or password is wrong';
/** The same answer for every refused refresh: it never tells which case it was. */
export const INVALID_REFRESH = 'The session has ended; sign in again';
/** A taken e-mail answers no more than this (spec US-1). */
export const EMAIL_UNUSABLE = 'This e-mail cannot be used';

interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

@Injectable()
export class SessionsService {
  private readonly logger = new Logger('Sessions');

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly users: UsersService,
    private readonly passwords: Passwords,
    private readonly accessTokens: AccessTokenSigner,
    private readonly clock: Clock,
  ) {}

  /** A new `customer` account, signed in at once (spec US-1). */
  async signUp(input: SignUpDto): Promise<SessionDto> {
    // Hashed before the insert, so a taken e-mail costs the same time as a new one.
    const passwordHash = await this.passwords.hash(input.password);
    const now = this.clock.now();
    try {
      return await this.db.transaction(async (tx) => {
        const user = await this.users.create(
          { email: input.email, name: input.name, passwordHash },
          tx,
        );
        return this.issue(tx, toSessionUser(user), newFamily(), now);
      });
    } catch (error) {
      if (pgErrorCode(error) === UNIQUE_VIOLATION) {
        throw new ConflictException(EMAIL_UNUSABLE, { cause: error });
      }
      throw error;
    }
  }

  async signIn(input: SignInDto): Promise<SessionDto> {
    const user = await this.users.findByEmail(input.email);
    // No account: the dummy hash is verified, so the answer takes the same time.
    const ok = await this.passwords.verify(user?.passwordHash ?? null, input.password);
    if (!user || !ok) throw new UnauthorizedException(WRONG_CREDENTIALS);
    if (this.passwords.needsRehash(user.passwordHash)) {
      const passwordHash = await this.passwords.hash(input.password);
      await this.users.update(user.id, { passwordHash }, user.id);
    }
    return this.db.transaction((tx) =>
      this.issue(tx, toSessionUser(user), newFamily(), this.clock.now()),
    );
  }

  /**
   * A new pair for a refresh token (research R-3, spec FR-012). The token is retired by
   * one statement, so of two concurrent refreshes exactly one retires it; the other
   * finds it just retired and gets the grace.
   */
  async refresh(token: string): Promise<SessionDto> {
    const hash = refreshTokenHash(token);
    const now = this.clock.now();
    // The transaction answers what happened instead of throwing, so a revocation it
    // made is committed before the request is refused.
    const outcome = await this.db.transaction(async (tx): Promise<RefreshOutcome> => {
      const [fresh] = await tx
        .update(refreshToken)
        .set({ usedAt: now })
        .where(
          and(
            eq(refreshToken.tokenHash, hash),
            isNull(refreshToken.usedAt),
            isNull(refreshToken.revokedAt),
            gt(refreshToken.expiresAt, now),
          ),
        )
        .returning();
      if (fresh) {
        const user = await this.userOf(tx, fresh.userId);
        return { session: await this.issue(tx, user, fresh.familyId, now) };
      }

      const [known] = await tx.select().from(refreshToken).where(eq(refreshToken.tokenHash, hash));
      // Unknown, or simply expired: refused, nothing else changes.
      if (!known || known.expiresAt <= now) return { refused: 'invalid' };
      if (known.revokedAt === null && known.usedAt !== null) {
        if (await this.inGrace(tx, known.familyId, known.usedAt, now)) {
          const user = await this.userOf(tx, known.userId);
          return { session: await this.issue(tx, user, known.familyId, now) };
        }
      }
      // A retired token used again outside the grace, or a revoked one: it may have
      // been stolen, so the whole sign-in ends (spec US-3).
      await this.revokeFamily(tx, known.familyId, now);
      return { refused: 'reused', familyId: known.familyId };
    });
    if ('session' in outcome) return outcome.session;
    if (outcome.refused === 'reused') {
      this.logger.warn(
        `A used or revoked refresh token came back; sign-in ${outcome.familyId} revoked`,
      );
    }
    throw new UnauthorizedException(INVALID_REFRESH);
  }

  /** Ends the sign-in of the token; an unknown token is no error (spec FR-013). */
  async signOut(token: string): Promise<void> {
    const [known] = await this.db
      .select({ familyId: refreshToken.familyId })
      .from(refreshToken)
      .where(eq(refreshToken.tokenHash, refreshTokenHash(token)));
    if (known) await this.revokeFamily(this.db, known.familyId, this.clock.now());
  }

  /**
   * Ends every sign-in of the user but the one `keepToken` belongs to (a password
   * change, spec FR-013). A token that is not the user's keeps nothing.
   */
  async revokeOtherSignIns(db: Executor, userId: string, keepToken: string): Promise<void> {
    const [kept] = await db
      .select({ familyId: refreshToken.familyId })
      .from(refreshToken)
      .where(
        and(
          eq(refreshToken.tokenHash, refreshTokenHash(keepToken)),
          eq(refreshToken.userId, userId),
        ),
      );
    await db
      .update(refreshToken)
      .set({ revokedAt: this.clock.now() })
      .where(
        and(
          eq(refreshToken.userId, userId),
          isNull(refreshToken.revokedAt),
          kept ? ne(refreshToken.familyId, kept.familyId) : undefined,
        ),
      );
  }

  /**
   * The latest retired token of a sign-in, retired less than 30 s ago, may be used
   * again (spec FR-012): two tabs, or an answer lost on the way.
   */
  private async inGrace(tx: Executor, familyId: string, usedAt: Date, now: Date) {
    if (now.getTime() - usedAt.getTime() > REFRESH_GRACE_SECONDS * 1000) return false;
    const [latest] = await tx
      .select({ usedAt: refreshToken.usedAt })
      .from(refreshToken)
      .where(and(eq(refreshToken.familyId, familyId), isNotNull(refreshToken.usedAt)))
      .orderBy(desc(refreshToken.usedAt))
      .limit(1);
    return latest?.usedAt?.getTime() === usedAt.getTime();
  }

  private async revokeFamily(db: Executor, familyId: string, now: Date): Promise<void> {
    await db
      .update(refreshToken)
      .set({ revokedAt: now })
      .where(and(eq(refreshToken.familyId, familyId), isNull(refreshToken.revokedAt)));
  }

  private async userOf(tx: Executor, id: string): Promise<SessionUser> {
    // The FK keeps every token's user; no account is ever deleted in the MVP.
    return toSessionUser((await this.users.findById(id, tx))!);
  }

  /** A new refresh token in the family and an access token with the current role. */
  private async issue(
    tx: Executor,
    user: SessionUser,
    familyId: string,
    now: Date,
  ): Promise<SessionDto> {
    const refresh = newRefreshToken(now);
    await tx.insert(refreshToken).values({
      userId: user.id,
      familyId,
      tokenHash: refresh.hash,
      issuedAt: now,
      expiresAt: refresh.expiresAt,
    });
    const access = await this.accessTokens.sign(user, now);
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken: refresh.token,
      refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
      user,
    };
  }
}

type RefreshOutcome =
  { session: SessionDto } | { refused: 'invalid' } | { refused: 'reused'; familyId: string };

function toSessionUser(row: UserRow): SessionUser {
  return { id: row.id, email: row.email, name: row.name, role: row.role as Role };
}

/** A sign-in's family id; random, nothing is ordered by it. */
function newFamily(): string {
  return crypto.randomUUID();
}
