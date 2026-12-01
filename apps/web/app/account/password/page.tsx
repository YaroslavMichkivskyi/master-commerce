import { PASSWORD_MAX, PASSWORD_MIN } from '@master-commerce/dto/identity-rules';
import type { Metadata } from 'next';
import { ActionForm, Field, Submit } from '../../../components/account/form';
import { changePassword } from '../../../lib/actions/account';
import { noindex } from '../../../lib/seo';

// The password (spec FR-030, US-3): the current one and the new one; every other session
// of the account ends, this one stays. Per request, never indexed (FR-032).

export const dynamic = 'force-dynamic';
export const metadata: Metadata = noindex('Password');

export default function PasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-bold text-text">Password</h1>
      <ActionForm action={changePassword} className="max-w-md">
        <Field
          name="currentPassword"
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={PASSWORD_MAX}
        />
        <Field
          name="newPassword"
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          minLength={PASSWORD_MIN}
          maxLength={PASSWORD_MAX}
          hint={`${PASSWORD_MIN} to ${PASSWORD_MAX} characters. Every other device will be signed out.`}
        />
        <Field
          name="newPasswordRepeat"
          label="Repeat the new password"
          type="password"
          autoComplete="new-password"
          required
          maxLength={PASSWORD_MAX}
        />
        <Submit>Change the password</Submit>
      </ActionForm>
    </>
  );
}
