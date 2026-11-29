import { createHash } from 'node:crypto';
import { HttpException, HttpStatus, Injectable, type OnModuleDestroy } from '@nestjs/common';

// Slows down password guessing (spec FR-022, US-6; research R-5). Fixed windows of
// 15 minutes, kept in this gateway's memory: shared counters across instances are
// TASK-25. Counted per client address, which the gateway reads from X-Forwarded-For only
// when the hop is trusted (GATEWAY_TRUSTED_PROXIES).

export const WINDOW_SECONDS = 15 * 60;
/** Failed sign-ins for one e-mail from one address. */
export const FAILURES_PER_EMAIL = 5;
/** Sign-ins of any kind from one address. */
export const ATTEMPTS_PER_ADDRESS = 50;

interface Window {
  count: number;
  /** When the window ends, ms since the epoch. */
  endsAt: number;
}

/** `429` with the seconds to wait, which the guard sends as `Retry-After`. */
export class TooManySignInsError extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      `Too many sign-in attempts; try again in ${String(retryAfterSeconds)} seconds`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

@Injectable()
export class SignInLimiter implements OnModuleDestroy {
  private readonly windows = new Map<string, Window>();
  private readonly sweeper: NodeJS.Timeout;

  /** `now` is injectable so tests can move time. */
  constructor(private readonly now: () => number = Date.now) {
    // Ended windows go away even when their keys never come back: memory stays bounded.
    this.sweeper = setInterval(() => this.sweep(), 60_000);
    this.sweeper.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.sweeper);
  }

  /**
   * Before a sign-in is passed on: counts it against the address and refuses it while
   * either limit is reached. A refused attempt counts no further failure.
   */
  admit(email: string, address: string): void {
    const blocked = [
      this.reached(this.failureKey(email, address), FAILURES_PER_EMAIL),
      this.reached(this.addressKey(address), ATTEMPTS_PER_ADDRESS),
    ].filter((w): w is Window => w !== undefined);
    if (blocked.length > 0) {
      const endsAt = Math.max(...blocked.map((w) => w.endsAt));
      throw new TooManySignInsError(Math.max(1, Math.ceil((endsAt - this.now()) / 1000)));
    }
    this.count(this.addressKey(address));
  }

  /** A wrong e-mail or password: one more failure for that e-mail from that address. */
  failed(email: string, address: string): void {
    this.count(this.failureKey(email, address));
  }

  /** The right password clears the failures of that e-mail from that address. */
  succeeded(email: string, address: string): void {
    this.windows.delete(this.failureKey(email, address));
  }

  /** How many windows are kept now; for tests of the sweep. */
  get size(): number {
    return this.windows.size;
  }

  sweep(): void {
    const now = this.now();
    for (const [key, window] of this.windows) if (window.endsAt <= now) this.windows.delete(key);
  }

  /** The e-mail is kept hashed: the gateway's memory holds no list of e-mails tried. */
  private failureKey(email: string, address: string): string {
    const hash = createHash('sha256').update(email.trim().toLowerCase()).digest('base64url');
    return `failures:${hash}:${address}`;
  }

  private addressKey(address: string): string {
    return `attempts:${address}`;
  }

  private reached(key: string, limit: number): Window | undefined {
    const window = this.live(key);
    return window && window.count >= limit ? window : undefined;
  }

  private count(key: string): void {
    const window = this.live(key);
    if (window) window.count += 1;
    else this.windows.set(key, { count: 1, endsAt: this.now() + WINDOW_SECONDS * 1000 });
  }

  private live(key: string): Window | undefined {
    const window = this.windows.get(key);
    if (window && window.endsAt <= this.now()) {
      this.windows.delete(key);
      return undefined;
    }
    return window;
  }
}
