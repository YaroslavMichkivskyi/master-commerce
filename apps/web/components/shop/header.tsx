import type { StorefrontCategoryNodeDto } from '@master-commerce/dto';
import { Button, ButtonLink } from '../ui/button';
import { cx } from '../ui/cx';
import { SearchIcon, UserIcon } from '../ui/icons';
import { Input } from '../ui/input';
import { MegaMenu } from './mega-menu';
import { ThemeSwitch } from './theme-switch';

// The site header (FR-003, FR-007, US-3): a skip link, the logo, the catalog menu, the
// search form (GET /search, works without JavaScript), the theme switch and the account
// link, on a dark band in both themes. One row from 768 px; on phones the search takes a
// second row.

/** The logo; `onHeader` colours it for the dark header (the footer keeps the page's). */
export function Logo({ onHeader = false }: { onHeader?: boolean }) {
  return (
    <a
      href="/"
      className={cx(
        'flex items-center gap-2 text-base font-bold no-underline md:text-lg',
        onHeader ? 'text-on-header' : 'text-text',
      )}
    >
      <span aria-hidden="true" className="size-7 rounded-md bg-accent-gradient" />
      <span>
        master-<span className={onHeader ? 'text-header-accent' : 'text-accent'}>commerce</span>
      </span>
    </a>
  );
}

export function SearchForm() {
  return (
    // One focus ring around the field and its button together (the field's own ring would
    // run under the button).
    <form
      method="get"
      action="/search"
      role="search"
      className="flex w-full rounded-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus"
    >
      <Input
        type="search"
        name="q"
        placeholder="Search products"
        aria-label="Search products"
        maxLength={200}
        className="rounded-r-none focus-visible:outline-none"
      />
      <Button
        type="submit"
        size="icon"
        className="rounded-l-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-accent focus-visible:ring-inset"
        aria-label="Search"
      >
        <SearchIcon />
      </Button>
    </form>
  );
}

/**
 * The same link for every visitor (TASK-7 FR-033): the header is part of cached catalog
 * HTML, so it never shows whether anyone is signed in; proxy.ts sends to sign-in or on.
 */
export function AccountLink() {
  return (
    <ButtonLink href="/account" variant="header" size="icon" aria-label="Account">
      <UserIcon />
    </ButtonLink>
  );
}

export function SiteHeader({ tree }: { tree: readonly StorefrontCategoryNodeDto[] }) {
  return (
    <header className="header-focus sticky top-0 z-30 bg-header">
      <a
        href="#main"
        className="sr-only rounded-md bg-accent px-3 py-2 text-on-accent focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to content
      </a>
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 md:gap-x-4">
        <Logo onHeader />
        <div className="ml-auto md:ml-0">
          <MegaMenu tree={tree} />
        </div>
        {/* Each control is where it is seen, so Tab follows the screen (WCAG 2.4.3): on a
            phone the switch is on the first row and the account link ends the second, after
            the search (the first row has no room for both); from 768 px both follow the
            search. The hidden ones (display: none) take no focus. */}
        <div className="flex md:hidden">
          <ThemeSwitch />
        </div>
        <div className="flex w-full items-center gap-2 md:w-auto md:flex-1">
          <div className="min-w-0 flex-1">
            <SearchForm />
          </div>
          <div className="flex md:hidden">
            <AccountLink />
          </div>
        </div>
        <div className="hidden md:flex">
          <ThemeSwitch />
          <AccountLink />
        </div>
      </div>
    </header>
  );
}
