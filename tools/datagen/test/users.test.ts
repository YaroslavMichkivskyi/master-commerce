import { describe, expect, it } from 'vitest';
import { usersLine } from '../src/cli.js';
import { LOCAL_USERS } from '../src/identity/users.js';

// The local users (research R-7); identity-service's datagen-users test loads them and
// checks their passwords with the service's own code.

describe('local users', () => {
  it('are one admin and three customers with distinct, normalised e-mails', () => {
    expect(LOCAL_USERS.map((u) => u.role).sort()).toEqual([
      'admin',
      'customer',
      'customer',
      'customer',
    ]);
    const emails = LOCAL_USERS.map((u) => u.email);
    expect(new Set(emails).size).toBe(4);
    for (const email of emails) expect(email).toBe(email.trim().toLowerCase());
  });

  it('carry argon2id hashes at the service parameters', () => {
    for (const u of LOCAL_USERS) {
      expect(u.passwordHash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    }
  });

  it('report where they went, never a password', () => {
    expect(usersLine(4, 'postgres://identity:secret@db:5432/identity')).toBe(
      '  users: 4 into db:5432/identity (admin admin@master-commerce.test; passwords in the README)',
    );
    expect(usersLine(0, undefined)).toContain('left out');
  });
});
