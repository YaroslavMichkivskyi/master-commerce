'use client';

import { usePathname } from 'next/navigation';
import { cx } from '../ui/cx';

// The account's sections. Rendered on the server too, so it works without JavaScript; the
// current one is marked for assistive technology (`aria-current`) and by its look.

const SECTIONS = [
  { href: '/account', label: 'Profile' },
  { href: '/account/password', label: 'Password' },
  { href: '/account/addresses', label: 'Addresses' },
] as const;

export function AccountNav() {
  const path = usePathname();
  return (
    <ul className="flex flex-wrap gap-1 md:flex-col">
      {SECTIONS.map((s) => {
        const current = path === s.href;
        return (
          <li key={s.href}>
            <a
              href={s.href}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'block rounded-md px-3 py-2 text-sm font-medium no-underline',
                current ? 'bg-accent-soft text-accent' : 'text-text hover:bg-surface-2',
              )}
            >
              {s.label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
