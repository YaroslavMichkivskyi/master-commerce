import type {
  AddressDto,
  AddressListDto,
  ChangePasswordDto,
  CreateAddressDto,
  ProblemDto,
  ProfileDto,
  SessionDto,
  SignInDto,
  SignUpDto,
  UpdateAddressDto,
} from '@master-commerce/dto';
import { gatewayUrl } from './gateway';

// The identity API of the gateway (TASK-7 contracts/http.md), server side only: from the
// server actions, the account pages and proxy.ts. Never cached: every answer is personal.

const TIMEOUT_MS = 5000;

export type IdentityAnswer<T> =
  | { kind: 'ok'; data: T; etag: string | null }
  /** A `4xx` of identity or the gateway: what to show, and which fields it named. */
  | { kind: 'problem'; status: number; detail: string; fields: Record<string, string[]> }
  | { kind: 'unavailable' };

/** Who is calling: the session's access token, and the visitor's address (research R-5). */
export interface Caller {
  accessToken?: string;
  /** X-Forwarded-For as the web server got it; the gateway counts sign-ins by it. */
  forwardedFor?: string | null;
}

interface CallOptions extends Caller {
  body?: unknown;
  ifMatch?: string;
}

async function call<T>(
  method: string,
  path: string,
  options: CallOptions = {},
): Promise<IdentityAnswer<T>> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.accessToken) headers.authorization = `Bearer ${options.accessToken}`;
  if (options.ifMatch) headers['if-match'] = options.ifMatch;
  if (options.forwardedFor) headers['x-forwarded-for'] = options.forwardedFor;
  let res: Response;
  try {
    res = await fetch(new URL(`/api/v1${path}`, gatewayUrl()), {
      method,
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    return { kind: 'unavailable' };
  }
  if (res.status >= 500) {
    await res.body?.cancel().catch(() => undefined);
    return { kind: 'unavailable' };
  }
  let body: unknown;
  try {
    const text = await res.text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    // An answer that is not ours (a proxy page, a cut body): as good as no answer.
    return { kind: 'unavailable' };
  }
  if (res.ok) return { kind: 'ok', data: body as T, etag: res.headers.get('etag') };
  const problem = (body ?? {}) as Partial<ProblemDto>;
  const fields: Record<string, string[]> = {};
  for (const error of problem.errors ?? []) {
    fields[error.field] = [...(fields[error.field] ?? []), ...error.messages];
  }
  return {
    kind: 'problem',
    status: res.status,
    detail: problem.detail ?? 'Something went wrong',
    fields,
  };
}

export const identity = {
  signUp: (input: SignUpDto, caller: Caller) =>
    call<SessionDto>('POST', '/auth/sign-up', { ...caller, body: input }),
  signIn: (input: SignInDto, caller: Caller) =>
    call<SessionDto>('POST', '/auth/sign-in', { ...caller, body: input }),
  refresh: (refreshToken: string, caller: Caller) =>
    call<SessionDto>('POST', '/auth/refresh', { ...caller, body: { refreshToken } }),
  signOut: (refreshToken: string, caller: Caller) =>
    call<undefined>('POST', '/auth/sign-out', { ...caller, body: { refreshToken } }),

  profile: (caller: Caller) => call<ProfileDto>('GET', '/me', caller),
  rename: (name: string, version: number, caller: Caller) =>
    call<ProfileDto>('PATCH', '/me', {
      ...caller,
      body: { name },
      ifMatch: `"${String(version)}"`,
    }),
  changePassword: (input: ChangePasswordDto, caller: Caller) =>
    call<undefined>('PUT', '/me/password', { ...caller, body: input }),

  addresses: (caller: Caller) => call<AddressListDto>('GET', '/me/addresses', caller),
  addAddress: (input: CreateAddressDto, caller: Caller) =>
    call<AddressDto>('POST', '/me/addresses', { ...caller, body: input }),
  changeAddress: (id: string, version: number, input: UpdateAddressDto, caller: Caller) =>
    call<AddressDto>('PATCH', `/me/addresses/${encodeURIComponent(id)}`, {
      ...caller,
      body: input,
      ifMatch: `"${String(version)}"`,
    }),
  deleteAddress: (id: string, version: number, caller: Caller) =>
    call<undefined>('DELETE', `/me/addresses/${encodeURIComponent(id)}`, {
      ...caller,
      ifMatch: `"${String(version)}"`,
    }),
};
