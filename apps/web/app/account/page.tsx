import { NAME_MAX } from '@master-commerce/dto/identity-rules';
import type { Metadata } from 'next';
import { ActionForm, Field, Submit } from '../../components/account/form';
import { Unavailable } from '../../components/shop/states';
import { caller, ownData } from '../../lib/account';
import { rename } from '../../lib/actions/account';
import { identity } from '../../lib/identity';
import { noindex } from '../../lib/seo';

// The profile (spec FR-030, US-1): name (editable), e-mail, member since. Per request,
// never cached or indexed (FR-032); proxy.ts has made sure there is a session.

export const dynamic = 'force-dynamic';
export const metadata: Metadata = noindex('Your account');

const since = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' });

export default async function AccountPage() {
  const profile = ownData(await identity.profile(await caller()), '/account');
  if (!profile) return <Unavailable what="Your account" />;
  return (
    <>
      <h1 className="text-2xl font-bold text-text">Your account</h1>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
        <dt className="text-muted">E-mail</dt>
        <dd className="text-text sm:col-span-3">{profile.email}</dd>
        <dt className="text-muted">Member since</dt>
        <dd className="text-text sm:col-span-3">{since.format(new Date(profile.createdAt))}</dd>
      </dl>
      <section aria-labelledby="name-heading" className="flex max-w-md flex-col gap-4">
        <h2 id="name-heading" className="text-lg font-semibold text-text">
          Name
        </h2>
        <ActionForm action={rename} label="Your name">
          <input type="hidden" name="version" value={profile.version} />
          <Field
            name="name"
            label="Name"
            autoComplete="name"
            required
            maxLength={NAME_MAX}
            defaultValue={profile.name}
          />
          <Submit>Save the name</Submit>
        </ActionForm>
      </section>
    </>
  );
}
