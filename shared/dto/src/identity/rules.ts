// The rules of identity data as plain values, with no Nest or class-validator code: the
// DTOs validate with them, and the web app's forms read them through the package's
// `identity-rules` entry (a value import of the DTO classes is refused there).

export const ROLES = ['customer', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Spec FR-003: length only, no composition rules (NIST SP 800-63B). */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** A person's or a city's name. */
export const NAME_MAX = 100;
export const EMAIL_MAX = 254;

/** The EU member states, ISO 3166-1 alpha-2 (spec FR-015). */
export const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
] as const; // prettier-ignore
export type EuCountry = (typeof EU_COUNTRIES)[number];

export const ADDRESSES_MAX = 10;
export const ADDRESS_LINE_MAX = 200;

/** E.164: `+`, a country code and the number, 8 to 15 digits in all. */
export const PHONE_PATTERN = /^\+[1-9][0-9]{6,14}$/;
export const POSTAL_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/;
/** 32 random bytes in base64url, as identity issues them (research R-3). */
export const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
