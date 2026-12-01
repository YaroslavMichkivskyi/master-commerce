import type { AddressDto } from '@master-commerce/dto';
import { changeAddress, deleteAddress, makeDefault } from '../../lib/actions/account';
import { Badge } from '../ui/badge';
import { AddressFields, countryName } from './address-fields';
import { ActionForm, Submit } from './form';

// One saved address (spec FR-015, US-4): what it says, and its edit (a <details>, open
// without JavaScript too), make-default and delete forms. Each form sends the version it
// was shown, so a change made elsewhere meanwhile is refused, not overwritten.

function Which({ address }: { address: AddressDto }) {
  return (
    <>
      <input type="hidden" name="id" value={address.id} />
      <input type="hidden" name="version" value={address.version} />
    </>
  );
}

export function AddressCard({ address }: { address: AddressDto }) {
  const title = `${address.line1}, ${address.city}`;
  return (
    <article
      aria-label={title}
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <address className="text-sm text-text not-italic">
          <span className="font-semibold">{address.fullName}</span>
          <br />
          {address.line1}
          {address.line2 ? (
            <>
              <br />
              {address.line2}
            </>
          ) : null}
          <br />
          {address.postalCode} {address.city}
          <br />
          {countryName(address.country)}
          <br />
          {address.phone}
        </address>
        {address.isDefault ? <Badge tone="accent">Default</Badge> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {address.isDefault ? null : (
          <ActionForm action={makeDefault} label={`Make ${title} the default`}>
            <Which address={address} />
            <Submit variant="secondary">Make default</Submit>
          </ActionForm>
        )}
        <ActionForm action={deleteAddress} label={`Delete ${title}`}>
          <Which address={address} />
          <Submit variant="ghost">Delete</Submit>
        </ActionForm>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-accent">Edit</summary>
        <ActionForm action={changeAddress} label={`Edit ${title}`} className="mt-4">
          <Which address={address} />
          <AddressFields address={address} />
          <Submit>Save the address</Submit>
        </ActionForm>
      </details>
    </article>
  );
}
