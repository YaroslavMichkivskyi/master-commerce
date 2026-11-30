import type { MetadataRoute } from 'next';
import { absolute } from '../lib/seo';

// robots.txt: everything but search and the account pages is crawlable; filtered lists
// stay crawlable so their `noindex, follow` is seen (FR-040, FR-042; TASK-7 FR-032).
// Per request, so SITE_URL of the running app is used, not the one of the build.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/search', '/account', '/sign-in', '/sign-up'],
    },
    sitemap: absolute('/sitemap.xml'),
  };
}
