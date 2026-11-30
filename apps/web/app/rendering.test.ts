import { describe, expect, it } from 'vitest';
import config from '../next.config';
import * as addresses from './account/addresses/page';
import * as account from './account/page';
import * as password from './account/password/page';
import * as brand from './brands/[slug]/page';
import * as category from './c/[slug]/page';
import * as product from './p/[slug]/page';
import * as home from './page';
import * as search from './search/page';
import * as signIn from './sign-in/page';
import * as signUp from './sign-up/page';

// How each page is rendered (ADR 0025). The export is the whole decision, so a change of
// it must be deliberate: this test fails and points at the ADR.
describe('rendering strategy (ADR 0025)', () => {
  it('builds product pages on demand and keeps them for 5 minutes (ISR)', () => {
    expect(product.revalidate).toBe(300);
    expect(product.generateStaticParams()).toEqual([]);
  });

  it('renders the home page per request: a build has no catalog to ask', () => {
    expect(home.dynamic).toBe('force-dynamic');
  });

  it('renders lists per request, so redirects, 404 and 5xx are real statuses', () => {
    for (const page of [category, brand, search] as Record<string, unknown>[]) {
      expect(page.revalidate).toBeUndefined();
      expect(page.dynamic).toBeUndefined();
      expect(page.generateStaticParams).toBeUndefined();
    }
  });

  it('renders the account, sign-in and sign-up per request, never indexed (TASK-7 FR-032)', () => {
    for (const page of [account, password, addresses, signIn, signUp]) {
      expect(page.dynamic).toBe('force-dynamic');
      expect(page.metadata.robots).toEqual({ index: false, follow: true });
    }
  });

  it('keeps the page and data caches in memory only: made-up addresses never fill a disk', () => {
    // Found by the AI review of TASK-36: every address, a 404 too, makes a cache entry.
    expect(config.experimental?.isrFlushToDisk).toBe(false);
  });
});
