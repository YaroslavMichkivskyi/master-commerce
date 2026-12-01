import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';

/**
 * argon2id at the OWASP minimum (research R-1): 19 MiB, 2 passes, 1 lane, a 16-byte salt
 * and a 32-byte hash. Node's own `crypto.argon2()` (research R-9): no native package.
 */
export const ARGON2_OPTIONS = { memory: 19_456, passes: 2, parallelism: 1 } as const;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const VERSION = 19; // argon2 1.3, the only version Node computes

interface PhcHash {
  memory: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  hash: Buffer;
}

/** The PHC string format argon2 tools share: `$argon2id$v=19$m=…,t=…,p=…$<salt>$<hash>`. */
const PHC = /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/** Base64 without padding, as the PHC format writes it. */
const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

export function formatPhc(h: PhcHash): string {
  return `$argon2id$v=${VERSION}$m=${h.memory},t=${h.passes},p=${h.parallelism}$${b64(h.salt)}$${b64(h.hash)}`;
}

/** The parts of an argon2id PHC string, or `null` for anything else. */
export function parsePhc(phc: string): PhcHash | null {
  const m = PHC.exec(phc);
  if (!m || Number(m[1]) !== VERSION) return null;
  const [memory, passes, parallelism] = [m[2], m[3], m[4]].map(Number) as [number, number, number];
  const salt = Buffer.from(m[5]!, 'base64');
  const hash = Buffer.from(m[6]!, 'base64');
  if (salt.length < 8 || hash.length < 16) return null;
  return { memory, passes, parallelism, salt, hash };
}

function derive(
  password: string,
  params: Omit<PhcHash, 'hash'>,
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    argon2(
      'argon2id',
      {
        message: password,
        nonce: params.salt,
        memory: params.memory,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength,
      },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

@Injectable()
export class Passwords {
  /**
   * Verified against when the e-mail is unknown, so a wrong e-mail costs the time of a
   * wrong password (spec FR-010). Made once, with the same parameters.
   */
  private readonly dummy: Promise<string>;

  constructor() {
    this.dummy = this.hash('no account has this password');
  }

  async hash(password: string): Promise<string> {
    const params = { ...ARGON2_OPTIONS, salt: randomBytes(SALT_BYTES) };
    return formatPhc({ ...params, hash: await derive(password, params, HASH_BYTES) });
  }

  /**
   * `true` only for the right password of an existing hash. With no hash (no such
   * account) it verifies against the dummy and answers `false` in the same time.
   */
  async verify(passwordHash: string | null, password: string): Promise<boolean> {
    if (passwordHash === null) {
      await this.check(await this.dummy, password);
      return false;
    }
    return this.check(passwordHash, password);
  }

  /** A hash made with other parameters is replaced on the next sign-in (research R-1). */
  needsRehash(passwordHash: string): boolean {
    const used = parsePhc(passwordHash);
    return (
      used === null ||
      used.memory !== ARGON2_OPTIONS.memory ||
      used.passes !== ARGON2_OPTIONS.passes ||
      used.parallelism !== ARGON2_OPTIONS.parallelism ||
      used.hash.length !== HASH_BYTES
    );
  }

  private async check(passwordHash: string, password: string): Promise<boolean> {
    const stored = parsePhc(passwordHash);
    if (!stored) return false; // a malformed hash never signs anyone in
    try {
      const computed = await derive(password, stored, stored.hash.length);
      return timingSafeEqual(computed, stored.hash);
    } catch {
      return false; // parameters argon2 refuses (a corrupted row)
    }
  }
}
