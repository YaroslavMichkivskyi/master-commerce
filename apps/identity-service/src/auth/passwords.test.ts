import { describe, expect, it } from 'vitest';
import { ARGON2_OPTIONS, formatPhc, parsePhc, Passwords } from './passwords.js';

// research R-1, R-9; spec FR-002, FR-010.

/**
 * Made by the reference implementation (the `argon2` CLI of phc-winner-argon2):
 * `echo -n 'correct horse battery staple' | argon2 saltsaltsaltsalt -id -t 2 -k 19456 -p 1 -l 32 -e`
 */
const REFERENCE =
  '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0c2FsdA$QKHrg5tayLGcN+Y0HVPNaBqykOVLUxlMkZycXE1uWRM';

describe('Passwords', () => {
  const passwords = new Passwords();

  it('verifies a hash of the reference implementation: the same algorithm and format', async () => {
    expect(await passwords.verify(REFERENCE, 'correct horse battery staple')).toBe(true);
    expect(await passwords.verify(REFERENCE, 'correct horse battery stapl')).toBe(false);
    expect(passwords.needsRehash(REFERENCE)).toBe(false);
  });

  it('hashes with argon2id at the OWASP minimum, salted: never the password itself', async () => {
    const a = await passwords.hash('correct-horse');
    const b = await passwords.hash('correct-horse');
    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    expect(a).not.toContain('correct-horse');
    expect(a).not.toBe(b);
  });

  it('verifies the right password only, the letter case and spaces counting', async () => {
    const stored = await passwords.hash('Correct Horse');
    expect(await passwords.verify(stored, 'Correct Horse')).toBe(true);
    expect(await passwords.verify(stored, 'correct horse')).toBe(false);
    expect(await passwords.verify(stored, 'Correct Horse ')).toBe(false);
  });

  it('answers false for no account, after doing the same work', async () => {
    const stored = await passwords.hash('correct-horse');
    const time = async (run: () => Promise<boolean>) => {
      const started = performance.now();
      expect(await run()).toBe(false);
      return performance.now() - started;
    };
    await time(() => passwords.verify(null, 'warm-up'));
    const wrong: number[] = [];
    const missing: number[] = [];
    for (let i = 0; i < 5; i++) {
      wrong.push(await time(() => passwords.verify(stored, 'wrong')));
      missing.push(await time(() => passwords.verify(null, 'wrong')));
    }
    const median = (xs: number[]) => xs.sort((x, y) => x - y)[2]!;
    // The same argon2 work: within a factor of 2 (CI machines are noisy), never ~0.
    expect(median(missing)).toBeGreaterThan(median(wrong) / 2);
    expect(median(missing)).toBeLessThan(median(wrong) * 2);
  });

  it.each([
    ['garbage', '$argon2id$garbage'],
    ['another algorithm', REFERENCE.replace('$argon2id$', '$argon2i$')],
    ['another version', REFERENCE.replace('v=19', 'v=16')],
    ['an impossible memory cost', REFERENCE.replace('m=19456', 'm=0')],
    [
      'a short salt',
      '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$QKHrg5tayLGcN+Y0HVPNaBqykOVLUxlMkZycXE1uWRM',
    ],
  ])('never signs in with %s as the stored hash', async (_what, stored) => {
    expect(await passwords.verify(stored, 'correct horse battery staple')).toBe(false);
  });

  it('asks to rehash hashes made with other parameters or not parsable', () => {
    expect(passwords.needsRehash(REFERENCE.replace('m=19456', 'm=4096'))).toBe(true);
    expect(passwords.needsRehash(REFERENCE.replace('t=2', 't=1'))).toBe(true);
    expect(passwords.needsRehash('$argon2i$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA')).toBe(true);
  });
});

describe('the PHC string', () => {
  it('reads and writes the same string back', () => {
    const parsed = parsePhc(REFERENCE)!;
    expect(parsed).toMatchObject({ ...ARGON2_OPTIONS });
    expect(parsed.salt.toString()).toBe('saltsaltsaltsalt');
    expect(formatPhc(parsed)).toBe(REFERENCE);
  });
});
