'use server';

import type { EuCountry } from '@master-commerce/dto';
import { revalidatePath } from 'next/cache';
import { caller, refreshToken, signInAgain } from '../account';
import { failed, type FormState, repeatMismatch, text, textValues } from '../form-state';
import { identity, type IdentityAnswer } from '../identity';

// The account forms (spec FR-030, US-4): name, password, addresses. Each answers its form;
// a refused token sends to sign-in, coming back to the same page.

const PROFILE = '/account';
const PASSWORD = '/account/password';
const ADDRESSES = '/account/addresses';

const ADDRESS_FIELDS = [
  'fullName',
  'phone',
  'country',
  'city',
  'postalCode',
  'line1',
  'line2',
] as const;

/**
 * The form's answer to `answer`: done with `message`, or what went wrong. A version
 * conflict (`412`) re-reads the page, so the form shows what is there now.
 */
function settle(
  answer: IdentityAnswer<unknown>,
  path: string,
  message: string,
  values?: Record<string, string>,
): FormState {
  if (answer.kind === 'problem' && answer.status === 401) signInAgain(path);
  if (answer.kind === 'ok' || (answer.kind === 'problem' && answer.status === 412)) {
    revalidatePath(path);
  }
  return answer.kind === 'ok' ? { status: 'done', message } : failed(answer, values);
}

const version = (form: FormData) => Number(text(form, 'version'));

function address(form: FormData) {
  const values = textValues(form, ADDRESS_FIELDS);
  return { values, input: { ...values, country: values.country as EuCountry } };
}

export async function rename(_state: FormState, form: FormData): Promise<FormState> {
  const values = textValues(form, ['name']);
  const answer = await identity.rename(values.name, version(form), await caller());
  return settle(answer, PROFILE, 'Your name is saved.', values);
}

export async function changePassword(_state: FormState, form: FormData): Promise<FormState> {
  const mismatch = repeatMismatch(form, 'newPassword', 'newPasswordRepeat');
  if (mismatch) return mismatch;
  const token = await refreshToken();
  if (!token) signInAgain(PASSWORD);
  const answer = await identity.changePassword(
    {
      currentPassword: text(form, 'currentPassword'),
      newPassword: text(form, 'newPassword'),
      refreshToken: token,
    },
    await caller(),
  );
  return settle(answer, PASSWORD, 'Your password is changed. Every other device was signed out.');
}

export async function addAddress(_state: FormState, form: FormData): Promise<FormState> {
  const { values, input } = address(form);
  const answer = await identity.addAddress(
    { ...input, isDefault: form.get('isDefault') === 'on' },
    await caller(),
  );
  return settle(answer, ADDRESSES, 'The address is added.', values);
}

export async function changeAddress(_state: FormState, form: FormData): Promise<FormState> {
  const { values, input } = address(form);
  const answer = await identity.changeAddress(
    text(form, 'id'),
    version(form),
    input,
    await caller(),
  );
  return settle(answer, ADDRESSES, 'The address is saved.', values);
}

export async function makeDefault(_state: FormState, form: FormData): Promise<FormState> {
  const answer = await identity.changeAddress(
    text(form, 'id'),
    version(form),
    { isDefault: true },
    await caller(),
  );
  return settle(answer, ADDRESSES, 'This is now the default address.');
}

export async function deleteAddress(_state: FormState, form: FormData): Promise<FormState> {
  const answer = await identity.deleteAddress(text(form, 'id'), version(form), await caller());
  return settle(answer, ADDRESSES, 'The address is deleted.');
}
