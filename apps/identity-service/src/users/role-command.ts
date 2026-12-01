import { ROLES, type Role } from '@master-commerce/dto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createPool } from '../db/database.js';
import { UsersService } from './users.service.js';

// `pnpm --filter identity-service user:role <email> <customer|admin>` (spec FR-005,
// research R-7): the only way an account becomes admin. It runs as the database owner,
// like `db:migrate`, so it needs nothing the service has and cannot be reached over HTTP.

export const USAGE = 'Usage: user:role <email> <customer|admin>';

export interface CommandResult {
  /** 0 done, 1 no such account, 2 wrong arguments. */
  code: number;
  message: string;
}

/** Sets the role; the access tokens already out keep theirs until they expire (≤ 15 min). */
export async function setRole(args: string[], ownerUrl: string): Promise<CommandResult> {
  const [rawEmail, role, ...extra] = args;
  if (!rawEmail || !role || extra.length > 0 || !(ROLES as readonly string[]).includes(role)) {
    return { code: 2, message: USAGE };
  }
  const email = rawEmail.trim().toLowerCase();
  const pool = createPool(ownerUrl);
  try {
    const user = await new UsersService(drizzle(pool)).setRole(email, role as Role);
    if (!user) return { code: 1, message: `No account has the e-mail ${email}` };
    return {
      code: 0,
      message:
        `${email} is now ${role}. Its current access token keeps the old role until it ` +
        'expires (at most 15 minutes); the next refresh gives the new one.',
    };
  } finally {
    await pool.end();
  }
}
