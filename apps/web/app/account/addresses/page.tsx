import { ADDRESSES_MAX } from '@master-commerce/dto/identity-rules';
import type { Metadata } from 'next';
import { AddressCard } from '../../../components/account/address-card';
import { AddressFields } from '../../../components/account/address-fields';
import { ActionForm, Submit } from '../../../components/account/form';
import { Unavailable } from '../../../components/shop/states';
import { caller, ownData } from '../../../lib/account';
import { addAddress } from '../../../lib/actions/account';
import { identity } from '../../../lib/identity';
import { noindex } from '../../../lib/seo';

// Delivery addresses (spec FR-015, US-4): the default first, then the newest; add up to
// ten. Per request, never indexed (FR-032).

export const dynamic = 'force-dynamic';
export const metadata: Metadata = noindex('Addresses');

export default async function AddressesPage() {
  const list = ownData(await identity.addresses(await caller()), '/account/addresses');
  if (!list) return <Unavailable what="Your account" />;
  const { items } = list;
  return (
    <>
      <h1 className="text-2xl font-bold text-text">Addresses</h1>
      {items.length ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {items.map((a) => (
            <li key={`${a.id}-${a.version}`}>
              <AddressCard address={a} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No addresses yet. The first one becomes the default.</p>
      )}
      <section aria-labelledby="add-heading" className="flex flex-col gap-4">
        <h2 id="add-heading" className="text-lg font-semibold text-text">
          Add an address
        </h2>
        {items.length < ADDRESSES_MAX ? (
          <ActionForm action={addAddress} label="Add an address">
            <AddressFields />
            <label className="flex items-center gap-2 text-sm text-text">
              <input type="checkbox" name="isDefault" className="size-4 accent-accent" />
              Make it the default
            </label>
            <Submit>Add the address</Submit>
          </ActionForm>
        ) : (
          <p className="text-sm text-muted">
            You keep {ADDRESSES_MAX} addresses, the most there can be. Delete one to add another.
          </p>
        )}
      </section>
    </>
  );
}
