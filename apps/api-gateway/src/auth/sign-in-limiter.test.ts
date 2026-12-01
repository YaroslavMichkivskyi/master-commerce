import { afterEach, describe, expect, it } from 'vitest';
import {
  ATTEMPTS_PER_ADDRESS,
  FAILURES_PER_EMAIL,
  SignInLimiter,
  TooManySignInsError,
  WINDOW_SECONDS,
} from './sign-in-limiter.js';

// spec FR-022, US-6; research R-5; test cases TC-24, TC-25.
describe('SignInLimiter', () => {
  let now = Date.parse('2026-11-29T10:00:00Z');
  const limiters: SignInLimiter[] = [];
  const limiter = () => {
    const l = new SignInLimiter(() => now);
    limiters.push(l);
    return l;
  };
  const later = (seconds: number) => (now += seconds * 1000);
  afterEach(() => limiters.splice(0).forEach((l) => l.onModuleDestroy()));

  /** A wrong password: admitted, and identity answers 401 — the failure counted stays. */
  const wrong = (l: SignInLimiter, email = 'jan@example.test', address = '203.0.113.7') => {
    l.admit(email, address);
  };

  it('refuses the 6th attempt after 5 failures for one e-mail, with the time to wait', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL; i++) wrong(l);
    later(60);
    try {
      l.admit('jan@example.test', '203.0.113.7');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(TooManySignInsError);
      expect((error as TooManySignInsError).getStatus()).toBe(429);
      expect((error as TooManySignInsError).retryAfterSeconds).toBe(WINDOW_SECONDS - 60);
    }
  });

  it('counts the e-mail in any letter case and with spaces as one', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL; i++)
      wrong(l, i % 2 ? ' JAN@example.test' : 'jan@example.test');
    expect(() => l.admit('Jan@Example.Test', '203.0.113.7')).toThrow(TooManySignInsError);
  });

  it('lets another address, and another e-mail from the same address, go on', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL; i++) wrong(l);
    expect(() => l.admit('jan@example.test', '198.51.100.1')).not.toThrow();
    expect(() => l.admit('eva@example.test', '203.0.113.7')).not.toThrow();
  });

  it('clears the failures on a success', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL - 1; i++) wrong(l);
    l.admit('jan@example.test', '203.0.113.7');
    l.succeeded('jan@example.test', '203.0.113.7');
    for (let i = 0; i < FAILURES_PER_EMAIL - 1; i++) wrong(l);
    expect(() => l.admit('jan@example.test', '203.0.113.7')).not.toThrow();
  });

  it('refuses the 6th of sign-ins sent at once, before any of them is answered', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL; i++) l.admit('jan@example.test', '203.0.113.7');
    expect(() => l.admit('jan@example.test', '203.0.113.7')).toThrow(TooManySignInsError);
  });

  it('gives the failure back when identity gives no verdict on the password', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL; i++) {
      l.admit('jan@example.test', '203.0.113.7');
      l.released('jan@example.test', '203.0.113.7');
    }
    expect(() => l.admit('jan@example.test', '203.0.113.7')).not.toThrow();
    // Nothing to give back: no window is made or taken below zero.
    l.released('eva@example.test', '203.0.113.7');
    expect(() => l.admit('eva@example.test', '203.0.113.7')).not.toThrow();
  });

  it('opens again when the window ends', () => {
    const l = limiter();
    for (let i = 0; i < FAILURES_PER_EMAIL; i++) wrong(l);
    later(WINDOW_SECONDS);
    expect(() => l.admit('jan@example.test', '203.0.113.7')).not.toThrow();
  });

  it(`refuses the ${String(ATTEMPTS_PER_ADDRESS + 1)}st attempt of any kind from one address`, () => {
    const l = limiter();
    for (let i = 0; i < ATTEMPTS_PER_ADDRESS; i++)
      l.admit(`user${String(i)}@example.test`, '203.0.113.7');
    expect(() => l.admit('new@example.test', '203.0.113.7')).toThrow(TooManySignInsError);
    expect(() => l.admit('new@example.test', '198.51.100.1')).not.toThrow();
  });

  it('keeps memory bounded: the sweep drops ended windows', () => {
    const l = limiter();
    for (let i = 0; i < 100; i++) wrong(l, `u${String(i)}@example.test`, `10.0.0.${String(i)}`);
    expect(l.size).toBe(200);
    later(WINDOW_SECONDS);
    l.sweep();
    expect(l.size).toBe(0);
  });

  it('keeps no e-mail in its keys', () => {
    const l = limiter();
    wrong(l, 'secret.person@example.test');
    const keys = [...(l as unknown as { windows: Map<string, unknown> }).windows.keys()];
    expect(keys.join(' ')).not.toContain('secret.person');
  });
});
