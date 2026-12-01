import 'reflect-metadata';
import {
  ChangePasswordDto,
  CreateAddressDto,
  RefreshTokenDto,
  SignInDto,
  SignUpDto,
  UpdateAddressDto,
} from '@master-commerce/dto';
import { type ClassConstructor, plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';

// The shared identity contracts as this service validates them (shared/README.md:
// shared/ is covered by the tests of the apps that use it).

/** The fields that fail, and the instance after the transforms. */
function check<T extends object>(type: ClassConstructor<T>, plain: object) {
  const instance = plainToInstance(type, plain);
  const errors = validateSync(instance, { whitelist: true, forbidNonWhitelisted: true });
  return { fields: errors.map((e) => e.property).sort(), instance };
}

const signUp = { email: 'jan@example.test', password: 'correct-horse', name: 'Jan' };

describe('SignUpDto (spec FR-001, FR-003)', () => {
  it('accepts a valid sign-up, the e-mail trimmed and lower-cased, the name trimmed', () => {
    const { fields, instance } = check(SignUpDto, {
      ...signUp,
      email: '  Jan@Example.TEST ',
      name: ' Jan ',
    });
    expect(fields).toEqual([]);
    expect(instance).toMatchObject({ email: 'jan@example.test', name: 'Jan' });
  });

  it.each([
    [7, ['password']],
    [8, []],
    [128, []],
    [129, ['password']],
  ])('a password of %i characters → %j', (length, failing) => {
    expect(check(SignUpDto, { ...signUp, password: 'p'.repeat(length) }).fields).toEqual(failing);
  });

  it('keeps the password as typed: spaces count, no trimming', () => {
    const { fields, instance } = check(SignUpDto, { ...signUp, password: '  spaced  ' });
    expect(fields).toEqual([]);
    expect(instance.password).toBe('  spaced  ');
  });

  it('refuses the e-mail as the password, in any letter case', () => {
    const { fields } = check(SignUpDto, { ...signUp, password: 'JAN@example.test' });
    expect(fields).toEqual(['password']);
  });

  it.each([
    ['no e-mail', { email: undefined }, ['email']],
    ['not an e-mail', { email: 'jan.example.test' }, ['email']],
    ['an e-mail over 254 characters', { email: `${'a'.repeat(250)}@example.test` }, ['email']],
    ['an empty name', { name: '   ' }, ['name']],
    ['a name over 100 characters', { name: 'a'.repeat(101) }, ['name']],
    ['a number as the password', { password: 12345678 }, ['password']],
  ])('refuses %s', (_what, change, failing) => {
    expect(check(SignUpDto, { ...signUp, ...change }).fields).toEqual(failing);
  });

  it('refuses fields it does not know, such as a role', () => {
    expect(check(SignUpDto, { ...signUp, role: 'admin' }).fields).toEqual(['role']);
  });
});

describe('SignInDto', () => {
  it('accepts a short old password and normalises the e-mail', () => {
    const { fields, instance } = check(SignInDto, { email: 'JAN@example.test', password: 'x' });
    expect(fields).toEqual([]);
    expect(instance.email).toBe('jan@example.test');
  });

  it('refuses an empty or too long password', () => {
    expect(check(SignInDto, { email: 'a@b.cz', password: '' }).fields).toEqual(['password']);
    expect(check(SignInDto, { email: 'a@b.cz', password: 'p'.repeat(129) }).fields).toEqual([
      'password',
    ]);
  });
});

describe('RefreshTokenDto', () => {
  it.each([
    ['a base64url token of 32 bytes', 'tUOsJ2ny3b5tEfV0e2xZ4H1c9lUq7kQwTnS8JmRg0aA', []],
    ['a shorter one', 'tUOsJ2ny3b5tEfV0e2xZ4H1c9lUq7kQwTnS8JmRg0a', ['refreshToken']],
    ['plain base64 with + and /', 'tUOsJ2ny3b5tEfV0e2xZ4H1c9lUq7kQwTnS8JmRg0+/', ['refreshToken']],
    ['a JWT', 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiIxIn0.c2ln', ['refreshToken']],
  ])('%s → %j', (_what, refreshToken, failing) => {
    expect(check(RefreshTokenDto, { refreshToken }).fields).toEqual(failing);
  });
});

describe('ChangePasswordDto (spec FR-004)', () => {
  const change = {
    currentPassword: 'old',
    newPassword: 'new-password',
    refreshToken: 'tUOsJ2ny3b5tEfV0e2xZ4H1c9lUq7kQwTnS8JmRg0aA',
  };

  it('accepts a change; the new password follows the rules', () => {
    expect(check(ChangePasswordDto, change).fields).toEqual([]);
    expect(check(ChangePasswordDto, { ...change, newPassword: 'short' }).fields).toEqual([
      'newPassword',
    ]);
  });

  it('needs the current session token, so the others can be revoked', () => {
    expect(check(ChangePasswordDto, { ...change, refreshToken: undefined }).fields).toEqual([
      'refreshToken',
    ]);
  });
});

const address = {
  fullName: 'Jan Novak',
  phone: '+420601234567',
  country: 'CZ',
  city: 'Ostrava',
  postalCode: '702 00',
  line1: 'Nadrazni 1',
};

describe('CreateAddressDto (spec FR-015)', () => {
  it('accepts an address; a phone as people type it is normalised', () => {
    const { fields, instance } = check(CreateAddressDto, {
      ...address,
      phone: '+420 (601) 234-567',
    });
    expect(fields).toEqual([]);
    expect(instance.phone).toBe('+420601234567');
  });

  it('turns an empty second line into none and trims the fields', () => {
    const { instance } = check(CreateAddressDto, { ...address, line2: '  ', city: ' Ostrava ' });
    expect(instance).toMatchObject({ line2: null, city: 'Ostrava' });
  });

  it.each([
    ['a phone without +', { phone: '420601234567' }, ['phone']],
    ['a too short phone', { phone: '+42012' }, ['phone']],
    ['a country outside the EU', { country: 'US' }, ['country']],
    ['the United Kingdom', { country: 'GB' }, ['country']],
    ['a lower-case country', { country: 'cz' }, ['country']],
    ['a malformed postal code', { postalCode: '#1' }, ['postalCode']],
    ['an empty city', { city: '' }, ['city']],
    ['a first line over 200 characters', { line1: 'a'.repeat(201) }, ['line1']],
    ['a second line over 200 characters', { line2: 'a'.repeat(201) }, ['line2']],
    ['isDefault as a string', { isDefault: 'yes' }, ['isDefault']],
  ])('refuses %s', (_what, change, failing) => {
    expect(check(CreateAddressDto, { ...address, ...change }).fields).toEqual(failing);
  });

  it('names every missing field at once', () => {
    expect(check(CreateAddressDto, {}).fields).toEqual([
      'city',
      'country',
      'fullName',
      'line1',
      'phone',
      'postalCode',
    ]);
  });
});

describe('UpdateAddressDto', () => {
  it('accepts any subset of fields, and null to clear the second line', () => {
    expect(check(UpdateAddressDto, { city: 'Brno' }).fields).toEqual([]);
    expect(check(UpdateAddressDto, { line2: null }).fields).toEqual([]);
  });

  it('refuses null for a field that must be there', () => {
    expect(check(UpdateAddressDto, { city: null }).fields).toEqual(['city']);
  });

  it('can make an address the default, never take the default away', () => {
    expect(check(UpdateAddressDto, { isDefault: true }).fields).toEqual([]);
    expect(check(UpdateAddressDto, { isDefault: false }).fields).toEqual(['isDefault']);
  });
});
