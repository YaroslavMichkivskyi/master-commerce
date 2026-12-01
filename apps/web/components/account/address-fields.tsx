import type { AddressDto } from '@master-commerce/dto';
import { ADDRESS_LINE_MAX, EU_COUNTRIES, NAME_MAX } from '@master-commerce/dto/identity-rules';
import { Field } from './form';

// The fields of a delivery address (spec FR-015), empty for a new one or filled with
// `address` to edit it. Identity checks them all again; the limits here only save a trip.

const names = new Intl.DisplayNames(['en'], { type: 'region' });

/** The EU member states by their English name. */
export const COUNTRIES = EU_COUNTRIES.map((code) => ({
  value: code,
  label: names.of(code) ?? code,
})).sort((a, b) => a.label.localeCompare(b.label, 'en'));

export const countryName = (code: string) => names.of(code) ?? code;

export function AddressFields({ address }: { address?: AddressDto }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Field
        name="fullName"
        label="Full name"
        autoComplete="name"
        required
        maxLength={NAME_MAX}
        defaultValue={address?.fullName}
      />
      <Field
        name="phone"
        label="Phone"
        type="tel"
        autoComplete="tel"
        required
        hint="With the country code, like +420 601 234 567"
        defaultValue={address?.phone}
      />
      <Field
        name="line1"
        label="Street and number"
        autoComplete="address-line1"
        required
        maxLength={ADDRESS_LINE_MAX}
        defaultValue={address?.line1}
      />
      <Field
        name="line2"
        label="Flat, floor (optional)"
        autoComplete="address-line2"
        maxLength={ADDRESS_LINE_MAX}
        defaultValue={address?.line2 ?? ''}
      />
      <Field
        name="city"
        label="City"
        autoComplete="address-level2"
        required
        maxLength={NAME_MAX}
        defaultValue={address?.city}
      />
      <Field
        name="postalCode"
        label="Postal code"
        autoComplete="postal-code"
        required
        maxLength={10}
        defaultValue={address?.postalCode}
      />
      <Field
        name="country"
        label="Country"
        required
        options={COUNTRIES}
        defaultValue={address?.country ?? 'CZ'}
      />
    </div>
  );
}
