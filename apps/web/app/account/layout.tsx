import type { ReactNode } from 'react';
import { AccountNav } from '../../components/account/account-nav';
import { Button } from '../../components/ui/button';
import { signOut } from '../../lib/actions/session';

// The frame of every account page (spec FR-030): its sections and the sign-out button, a
// form of its own, so it works without JavaScript and is protected like any action.

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-6 md:grid-cols-4">
      <nav aria-label="Account" className="flex flex-col gap-4">
        <AccountNav />
        <form action={signOut}>
          <Button type="submit" variant="secondary" size="sm">
            Sign out
          </Button>
        </form>
      </nav>
      <div className="flex flex-col gap-6 md:col-span-3">{children}</div>
    </div>
  );
}
