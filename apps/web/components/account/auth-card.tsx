import type { ReactNode } from 'react';
import { CheckIcon } from '../ui/icons';
import { CircuitArt } from './circuit-art';

// The frame of sign-in and sign-up: from 768 px a brand panel on the left (a line, three
// reasons and a drawn circuit board) and the form on the right; on a phone the form alone. The link to the other page is underlined: in a line of text
// colour alone does not tell it apart (WCAG 1.4.1).

const WHY = [
  'Delivery addresses saved for checkout',
  'Your orders and their status in one place',
  'One sign-in on every device',
];

export function AuthCard({
  title,
  lead,
  children,
  other,
}: {
  title: string;
  /** One line under the heading. */
  lead: string;
  children: ReactNode;
  other: { question: string; href: string; label: string };
}) {
  return (
    <div className="flex justify-center md:py-10">
      <section className="grid w-full max-w-md overflow-hidden rounded-lg border border-border bg-surface shadow-card md:max-w-4xl md:grid-cols-2">
        <div className="hidden bg-brand-panel p-10 text-on-brand-panel md:flex md:flex-col md:gap-6">
          <p className="text-2xl leading-snug font-bold">
            Everything for your next build, in one account.
          </p>
          <ul className="flex flex-col gap-3">
            {WHY.map((line) => (
              <li key={line} className="flex items-start gap-3">
                <CheckIcon className="mt-0.5 size-5 shrink-0 text-brand-panel-accent" />
                {line}
              </li>
            ))}
          </ul>
          <CircuitArt className="mt-auto min-h-0 w-full flex-1" />
        </div>
        <div className="flex flex-col gap-6 px-6 py-8 md:px-10 md:py-10">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold text-text">{title}</h1>
            <p className="text-base text-muted">{lead}</p>
          </div>
          {children}
          <p className="text-base text-muted">
            {other.question}{' '}
            <a href={other.href} className="font-semibold text-accent underline">
              {other.label}
            </a>
          </p>
        </div>
      </section>
    </div>
  );
}
