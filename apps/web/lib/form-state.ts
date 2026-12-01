import type { IdentityAnswer } from './identity';

// What a server action answers its form with (ADR 0027): the form shows the message and
// each field's errors, and keeps what was typed — never a password.

export interface FormState {
  status: 'idle' | 'error' | 'done';
  message?: string;
  /** Messages per field name, as identity named the fields. */
  fields?: Record<string, string[]>;
  /** What was typed, put back into the fields after an error. */
  values?: Record<string, string>;
}

export const IDLE: FormState = { status: 'idle' };

const UNAVAILABLE = 'This is unavailable right now. Please try again in a moment.';

/** `phone must be …` reads as a sentence: `Phone must be …`. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A text field of a form; missing (or a file) is `''`. */
export function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

/** The text fields of a form, by name. */
export function textValues<N extends string>(
  form: FormData,
  names: readonly N[],
): Record<N, string> {
  return Object.fromEntries(names.map((name) => [name, text(form, name)])) as Record<N, string>;
}

/**
 * A new password typed twice: `null` when both match, otherwise the error to answer with.
 * Checked by the web server alone — identity never receives the repeat.
 */
export function repeatMismatch(
  form: FormData,
  password: string,
  repeat: string,
  values?: Record<string, string>,
): FormState | null {
  if (text(form, password) === text(form, repeat)) return null;
  return {
    status: 'error',
    message: 'The passwords do not match.',
    fields: { [repeat]: ['Type the same password twice.'] },
    values,
  };
}

/** A refused or failed answer, as the form shows it. */
export function failed(
  answer: Exclude<IdentityAnswer<unknown>, { kind: 'ok' }>,
  values?: Record<string, string>,
): FormState {
  if (answer.kind === 'unavailable') return { status: 'error', message: UNAVAILABLE, values };
  const fields = Object.fromEntries(
    Object.entries(answer.fields).map(([name, messages]) => [name, messages.map(sentence)]),
  );
  return { status: 'error', message: answer.detail, fields, values };
}
