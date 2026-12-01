'use server';

import { redirect } from 'next/navigation';
import { caller, endSession, refreshToken, startSession } from '../account';
import { failed, type FormState, repeatMismatch, text, textValues } from '../form-state';
import { identity } from '../identity';
import { safeNext } from '../session';

// Sign-up, sign-in and sign-out (spec FR-030, US-1, US-2): server actions, so the forms
// post without JavaScript too; the session cookies are set on their answer (ADR 0027).

/** The visitor's address only: a session being replaced is not sent along. */
const visitor = async () => ({ forwardedFor: (await caller()).forwardedFor });

export async function signUp(_state: FormState, form: FormData): Promise<FormState> {
  const values = textValues(form, ['email', 'name']);
  const mismatch = repeatMismatch(form, 'password', 'passwordRepeat', values);
  if (mismatch) return mismatch;
  const answer = await identity.signUp(
    { email: values.email, name: values.name, password: text(form, 'password') },
    await visitor(),
  );
  if (answer.kind !== 'ok') return failed(answer, values);
  await startSession(answer.data);
  redirect(safeNext(text(form, 'next')));
}

export async function signIn(_state: FormState, form: FormData): Promise<FormState> {
  const values = textValues(form, ['email']);
  const answer = await identity.signIn(
    { email: values.email, password: text(form, 'password') },
    await visitor(),
  );
  if (answer.kind !== 'ok') return failed(answer, values);
  await startSession(answer.data);
  redirect(safeNext(text(form, 'next')));
}

/** Revokes the refresh token and drops both cookies, whatever identity answers. */
export async function signOut(): Promise<void> {
  const token = await refreshToken();
  if (token) await identity.signOut(token, await visitor());
  await endSession();
  redirect('/');
}
