// The request an account page or a server action sees, for tests: its cookies and the
// visitor's address, and the cookies the answer sets. A test file mocks `next/headers`
// with `nextHeaders` and sets the cookies it needs with `visitor()`.

export interface SetCookie {
  name: string;
  value: string;
  options: Record<string, unknown>;
}

const state = {
  cookies: new Map<string, string>(),
  set: [] as SetCookie[],
};

/** A visitor with these cookies; the cookies set so far are forgotten. */
export function visitor(cookies: Record<string, string> = {}): SetCookie[] {
  state.cookies = new Map(Object.entries(cookies));
  state.set = [];
  return state.set;
}

export const nextHeaders = {
  cookies: () =>
    Promise.resolve({
      get: (name: string) =>
        state.cookies.has(name) ? { name, value: state.cookies.get(name)! } : undefined,
      set: (name: string, value: string, options: Record<string, unknown>) => {
        state.set.push({ name, value, options });
      },
    }),
  headers: () => Promise.resolve(new Headers({ 'x-forwarded-for': '203.0.113.7' })),
};
