import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { ChangePasswordDto, ProfileDto, Role, UpdateProfileDto } from '@master-commerce/dto';
import { Passwords } from '../auth/passwords.js';
import { SessionsService } from '../auth/sessions.service.js';
import { DB, type Database } from '../db/database.js';
import { type UserRow, UsersService } from '../users/users.service.js';

// What the signed-in user does with their own account, under `/me` (spec FR-004,
// FR-013; contracts/http.md "Me").

export function toProfileDto(row: UserRow): ProfileDto {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as Role,
    createdAt: row.createdAt.toISOString(),
    version: row.version,
  };
}

/** A `400` naming one field, as validation failures do. */
function fieldError(field: string, message: string): BadRequestException {
  return new BadRequestException({
    message: 'The request is invalid',
    errors: [{ field, messages: [message] }],
  });
}

@Injectable()
export class AccountService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly users: UsersService,
    private readonly passwords: Passwords,
    private readonly sessions: SessionsService,
  ) {}

  async profile(userId: string): Promise<ProfileDto> {
    return toProfileDto(await this.user(userId));
  }

  /** Renames the user; based on the version read (`If-Match`, ADR 0022 §5). */
  async rename(userId: string, expected: number, input: UpdateProfileDto): Promise<ProfileDto> {
    const row = await this.users.update(userId, { name: input.name }, userId, expected);
    return toProfileDto(row ?? (await this.user(userId)));
  }

  /**
   * A new password, given the current one; every other sign-in ends (spec FR-004,
   * FR-013). Needs no `If-Match`: the current password is the proof, and the hash is not
   * something two clients edit.
   */
  async changePassword(userId: string, input: ChangePasswordDto): Promise<void> {
    const user = await this.user(userId);
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw fieldError('currentPassword', 'currentPassword is wrong');
    }
    if (input.newPassword.trim().toLowerCase() === user.email) {
      throw fieldError('newPassword', 'password must not be the e-mail');
    }
    const passwordHash = await this.passwords.hash(input.newPassword);
    await this.db.transaction(async (tx) => {
      await this.users.update(userId, { passwordHash }, userId, undefined, tx);
      await this.sessions.revokeOtherSignIns(tx, userId, input.refreshToken);
    });
  }

  private async user(userId: string): Promise<UserRow> {
    const row = await this.users.findById(userId);
    // The gateway passes only users it issued a token to, and no account is deleted
    // in the MVP: a missing row is a bug, not a client error.
    if (!row) throw new Error(`The signed-in user ${userId} does not exist`);
    return row;
  }
}
