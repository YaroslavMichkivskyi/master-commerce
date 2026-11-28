import type { Type as Class } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateBy,
  ValidateIf,
  type ValidationOptions,
} from 'class-validator';
import { Trim } from '../catalog-admin/common.dto.js';

// Contracts of the identity API (specs/007-identity/contracts/http.md).

export const ROLES = ['customer', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Spec FR-003: length only, no composition rules (NIST SP 800-63B). */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** The EU member states, ISO 3166-1 alpha-2 (spec FR-015). */
export const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU',
  'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
] as const; // prettier-ignore
export type EuCountry = (typeof EU_COUNTRIES)[number];

export const ADDRESSES_MAX = 10;

/** E.164: `+`, a country code and the number, 8 to 15 digits in all. */
export const PHONE_PATTERN = /^\+[1-9][0-9]{6,14}$/;
export const POSTAL_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/;
/** 32 random bytes in base64url, as identity issues them (research R-3). */
export const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** E-mails are stored trimmed and lower-cased (spec FR-001). */
const NormalizeEmail = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

/** Spaces, dots, dashes and brackets people type in a phone number are dropped. */
const NormalizePhone = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/[\s().-]/g, '') : value,
  );

/** The password must not be the e-mail, in any letter case (spec FR-003). */
const NotTheEmail = (options?: ValidationOptions): PropertyDecorator =>
  ValidateBy(
    {
      name: 'notTheEmail',
      validator: {
        validate: (value: unknown, args) => {
          const email = (args?.object as { email?: unknown }).email;
          return (
            typeof value !== 'string' ||
            typeof email !== 'string' ||
            value.trim().toLowerCase() !== email
          );
        },
        defaultMessage: () => 'password must not be the e-mail',
      },
    },
    options,
  );

class EmailField {
  @ApiProperty({ example: 'jan.novak@example.com', maxLength: 254 })
  @NormalizeEmail()
  @IsEmail({}, { message: 'email must be an e-mail address' })
  @MaxLength(254)
  email!: string;
}

export class SignUpDto extends EmailField {
  @ApiProperty({
    example: 'correct-horse-battery',
    minLength: PASSWORD_MIN,
    maxLength: PASSWORD_MAX,
    description: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters, not the e-mail`,
  })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX, {
    message: `password must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters long`,
  })
  @NotTheEmail()
  password!: string;

  @ApiProperty({ example: 'Jan Novak', minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  name!: string;
}

export class SignInDto extends EmailField {
  // Any length up to the maximum: rules may change, old passwords still sign in; the
  // maximum keeps a huge body from costing a hash.
  @ApiProperty({ example: 'correct-horse-battery', minLength: 1, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(1, PASSWORD_MAX)
  password!: string;
}

export class RefreshTokenDto {
  @ApiProperty({ example: 'tUOsJ2ny3b5tEfV0e2xZ4H1c9lUq7kQwTnS8JmRg0aA' })
  @Matches(REFRESH_TOKEN_PATTERN, { message: 'refreshToken must be a refresh token' })
  refreshToken!: string;
}

export class SessionUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'jan.novak@example.com' })
  email!: string;

  @ApiProperty({ example: 'Jan Novak' })
  name!: string;

  @ApiProperty({ enum: ROLES, example: 'customer' })
  role!: Role;
}

/** The answer of sign-up, sign-in and refresh (research R-2, R-3). */
export class SessionDto {
  @ApiProperty({ description: 'JWT (EdDSA); send as `Authorization: Bearer <token>`' })
  accessToken!: string;

  @ApiProperty({ format: 'date-time' })
  accessTokenExpiresAt!: string;

  @ApiProperty({ description: 'Usable once; refresh answers a new one' })
  refreshToken!: string;

  @ApiProperty({ format: 'date-time' })
  refreshTokenExpiresAt!: string;

  @ApiProperty({ type: () => SessionUserDto })
  user!: SessionUserDto;
}

export class ProfileDto extends SessionUserDto {
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({
    example: 2,
    description: 'Changes on every update; send it back as `If-Match: "2"` to change the profile',
  })
  version!: number;
}

export class UpdateProfileDto {
  @ApiProperty({ example: 'Jan Novak', minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  name!: string;
}

export class ChangePasswordDto extends RefreshTokenDto {
  @ApiProperty({ minLength: 1, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(1, PASSWORD_MAX)
  currentPassword!: string;

  @ApiProperty({
    minLength: PASSWORD_MIN,
    maxLength: PASSWORD_MAX,
    description: `${PASSWORD_MIN} to ${PASSWORD_MAX} characters, not the e-mail`,
  })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX, {
    message: `newPassword must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters long`,
  })
  newPassword!: string;
}

/** A delivery address as it is written (spec FR-015). */
export class CreateAddressDto {
  @ApiProperty({ example: 'Jan Novak', minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  fullName!: string;

  @ApiProperty({
    example: '+420601234567',
    pattern: PHONE_PATTERN.source,
    description: 'E.164; spaces, dots, dashes and brackets are dropped',
  })
  @NormalizePhone()
  @Matches(PHONE_PATTERN, { message: 'phone must be an international number, like +420601234567' })
  phone!: string;

  @ApiProperty({ enum: EU_COUNTRIES, example: 'CZ' })
  @IsIn(EU_COUNTRIES, { message: 'country must be an EU member state' })
  country!: EuCountry;

  @ApiProperty({ example: 'Ostrava', minLength: 1, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(1, 100)
  city!: string;

  @ApiProperty({ example: '702 00', pattern: POSTAL_CODE_PATTERN.source })
  @Trim()
  @Matches(POSTAL_CODE_PATTERN, { message: 'postalCode must be a postal code' })
  postalCode!: string;

  @ApiProperty({ example: 'Nadrazni 1', minLength: 1, maxLength: 200 })
  @Trim()
  @IsString()
  @Length(1, 200)
  line1!: string;

  @ApiPropertyOptional({ example: 'Flat 4', maxLength: 200, nullable: true })
  @Transform(({ value }: { value: unknown }) => {
    // An empty second line is no second line.
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  line2?: string | null;

  @ApiPropertyOptional({
    example: false,
    description: 'Make it the default; the first address always is',
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

// Annotated, so the declaration file names the type portably.
const PartialCreateAddressDto: Class<Partial<CreateAddressDto>> = PartialType(CreateAddressDto, {
  skipNullProperties: false,
});

/** Any fields; `line2: null` clears it; `isDefault: true` makes it the default. */
export class UpdateAddressDto extends PartialCreateAddressDto {
  // Only `true`: the default moves by choosing another one (contracts/http.md).
  @ApiPropertyOptional({ enum: [true], description: 'Make it the default' })
  @ValidateIf((_o: object, value: unknown) => value !== undefined)
  @IsIn([true], { message: 'isDefault can only be set to true; choose another default instead' })
  declare isDefault?: boolean;
}

export class AddressDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Jan Novak' })
  fullName!: string;

  @ApiProperty({ example: '+420601234567' })
  phone!: string;

  @ApiProperty({ enum: EU_COUNTRIES, example: 'CZ' })
  country!: EuCountry;

  @ApiProperty({ example: 'Ostrava' })
  city!: string;

  @ApiProperty({ example: '702 00' })
  postalCode!: string;

  @ApiProperty({ example: 'Nadrazni 1' })
  line1!: string;

  @ApiProperty({ example: null, nullable: true, type: String })
  line2!: string | null;

  @ApiProperty({ example: true })
  isDefault!: boolean;

  @ApiProperty({ example: 1, description: 'Send it back as `If-Match: "1"` to change the address' })
  version!: number;
}

export class AddressListDto {
  @ApiProperty({ type: () => [AddressDto], description: 'The default first, then the newest' })
  items!: AddressDto[];
}
