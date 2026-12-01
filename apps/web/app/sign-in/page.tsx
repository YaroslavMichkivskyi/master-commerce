import { EMAIL_MAX, PASSWORD_MAX } from '@master-commerce/dto/identity-rules';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '../../components/account/auth-card';
import { ActionForm, Field, Submit } from '../../components/account/form';
import { signedIn } from '../../lib/account';
import { signIn } from '../../lib/actions/session';
import { flatten, type SearchParams } from '../../lib/query';
import { noindex } from '../../lib/seo';
import { safeNext } from '../../lib/session';

// Sign-in (spec FR-030, US-2): per request, never indexed (FR-032); a signed-in visitor
// goes straight on. `next` is where they came from — a path of the shop only.

export const dynamic = 'force-dynamic';
export const metadata: Metadata = noindex('Sign in');

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const next = safeNext(flatten(await searchParams).next);
  if (await signedIn()) redirect(next);
  return (
    <AuthCard
      title="Sign in"
      lead="Welcome back. Sign in with your e-mail and password."
      other={{
        question: 'New here?',
        href: `/sign-up?next=${encodeURIComponent(next)}`,
        label: 'Create an account',
      }}
    >
      <ActionForm action={signIn} large>
        <input type="hidden" name="next" value={next} />
        <Field
          name="email"
          label="E-mail"
          type="email"
          autoComplete="email"
          required
          maxLength={EMAIL_MAX}
        />
        <Field
          name="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={PASSWORD_MAX}
        />
        <Submit>Sign in</Submit>
      </ActionForm>
    </AuthCard>
  );
}
