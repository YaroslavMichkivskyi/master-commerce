import {
  EMAIL_MAX,
  NAME_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
} from '@master-commerce/dto/identity-rules';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthCard } from '../../components/account/auth-card';
import { ActionForm, Field, Submit } from '../../components/account/form';
import { signedIn } from '../../lib/account';
import { signUp } from '../../lib/actions/session';
import { flatten, type SearchParams } from '../../lib/query';
import { noindex } from '../../lib/seo';
import { safeNext } from '../../lib/session';

// Sign-up (spec FR-030, US-1): per request, never indexed (FR-032); the new customer is
// signed in and lands on `next`, their profile by default.

export const dynamic = 'force-dynamic';
export const metadata: Metadata = noindex('Create an account');

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const next = safeNext(flatten(await searchParams).next);
  if (await signedIn()) redirect(next);
  return (
    <AuthCard
      title="Create an account"
      lead="It takes a minute: your name, e-mail and a password."
      other={{
        question: 'Have an account?',
        href: `/sign-in?next=${encodeURIComponent(next)}`,
        label: 'Sign in',
      }}
    >
      <ActionForm action={signUp} large>
        <input type="hidden" name="next" value={next} />
        <Field name="name" label="Name" autoComplete="name" required maxLength={NAME_MAX} />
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
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          hint={`${PASSWORD_MIN} to ${PASSWORD_MAX} characters; a phrase of a few words is easy to remember.`}
        />
        <Field
          name="passwordRepeat"
          label="Repeat the password"
          type="password"
          autoComplete="new-password"
          required
          maxLength={PASSWORD_MAX}
        />
        <Submit>Create the account</Submit>
      </ActionForm>
    </AuthCard>
  );
}
