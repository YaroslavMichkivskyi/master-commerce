import type { SessionDto } from '@master-commerce/dto';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { type Caller, identity, type IdentityAnswer } from './identity';
import { ACCESS_COOKIE, clearedCookies, REFRESH_COOKIE, safeNext, sessionCookies } from './session';

// The session as the account pages and the server actions see it (ADR 0027): read from
// the request's cookies, written to the answer's. Never imported by a catalog page.

/** Who is calling: the access token of the session and the visitor's address. */
export async function caller(): Promise<Caller> {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  return {
    accessToken: jar.get(ACCESS_COOKIE)?.value,
    forwardedFor: head.get('x-forwarded-for'),
  };
}

export async function refreshToken(): Promise<string | undefined> {
  return (await cookies()).get(REFRESH_COOKIE)?.value;
}

/** Only a server action may write cookies (a page cannot). */
export async function startSession(session: SessionDto): Promise<void> {
  const jar = await cookies();
  for (const c of sessionCookies(session)) jar.set(c.name, c.value, c.options);
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  for (const c of clearedCookies()) jar.set(c.name, c.value, c.options);
}

/**
 * Signed in with a token identity accepts. Only the presence of the cookie is not enough:
 * a token of old keys would send sign-in to the account and the account back to sign-in.
 */
export async function signedIn(): Promise<boolean> {
  const who = await caller();
  return Boolean(who.accessToken) && (await identity.profile(who)).kind === 'ok';
}

/** To sign-in, coming back to `path` afterwards. */
export function signInAgain(path: string): never {
  redirect(`/sign-in?next=${encodeURIComponent(safeNext(path))}`);
}

/**
 * The data of an account page: a refused token sends to sign-in (it ran out between the
 * proxy and the page, or the keys changed); `null` when identity is unavailable.
 */
export function ownData<T>(answer: IdentityAnswer<T>, path: string): T | null {
  if (answer.kind === 'ok') return answer.data;
  if (answer.kind === 'problem') signInAgain(path);
  return null;
}
