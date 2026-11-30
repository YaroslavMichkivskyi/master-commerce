'use client';

import {
  createContext,
  type InputHTMLAttributes,
  type ReactNode,
  useActionState,
  useContext,
  useEffect,
  useId,
  useState,
} from 'react';
import { useFormStatus } from 'react-dom';
import { IDLE, type FormState } from '../../lib/form-state';
import { Button, type ButtonVariant } from '../ui/button';
import { cx } from '../ui/cx';
import { EyeIcon, EyeOffIcon } from '../ui/icons';
import { Input, Select } from '../ui/input';

// A form posting to a server action (ADR 0027). Without JavaScript it is a plain post and
// the page comes back with the action's answer; with it, the same without a reload. The
// answer — a message, errors per field, what was typed — reaches every field below.

type Action = (state: FormState, form: FormData) => Promise<FormState>;

const Answer = createContext<{ state: FormState; large: boolean }>({
  state: IDLE,
  large: false,
});

export function ActionForm({
  action,
  children,
  className,
  label,
  large = false,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  /** The form's name for assistive technology, when the page has several. */
  label?: string;
  /** Taller fields, larger labels and a full-width button: a form that is the whole page. */
  large?: boolean;
}) {
  const [state, formAction] = useActionState(action, IDLE);
  return (
    <Answer.Provider value={{ state, large }}>
      <form
        action={formAction}
        aria-label={label}
        className={cx('flex flex-col', large ? 'gap-5' : 'gap-4', className)}
      >
        <Message state={state} />
        {children}
      </form>
    </Answer.Provider>
  );
}

/** The action's message: an error is announced at once, a success politely. */
function Message({ state }: { state: FormState }) {
  if (!state.message) return null;
  const error = state.status === 'error';
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={cx(
        'rounded-md px-3 py-2 text-sm',
        error ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success',
      )}
    >
      {state.message}
    </p>
  );
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'name' | 'id'> & {
  name: string;
  label: string;
  hint?: string;
  /** A drop-down of these instead of a text field. */
  options?: readonly { value: string; label: string }[];
};

/** A labelled field with its hint and errors; after an error it keeps what was typed. */
export function Field({
  name,
  label,
  hint,
  options,
  defaultValue,
  className,
  ...rest
}: FieldProps) {
  const { state, large } = useContext(Answer);
  const id = useId();
  const errors = state.fields?.[name] ?? [];
  // A password is never sent back, so it is never put back.
  const value = rest.type === 'password' ? undefined : (state.values?.[name] ?? defaultValue);
  const described = [hint ? `${id}-hint` : '', errors.length ? `${id}-error` : '']
    .filter(Boolean)
    .join(' ');
  const common = {
    id,
    name,
    'aria-invalid': errors.length ? true : undefined,
    'aria-describedby': described || undefined,
  };
  return (
    <div className={cx('flex flex-col', large ? 'gap-1.5' : 'gap-1', className)}>
      <label htmlFor={id} className={cx('font-medium text-text', large ? 'text-base' : 'text-sm')}>
        {label}
        {/* Seen, not read: assistive technology announces `required` itself. */}
        {rest.required ? (
          <span aria-hidden="true" className="text-danger">
            {' '}
            *
          </span>
        ) : null}
      </label>
      {options ? (
        <Select {...common} defaultValue={value} required={rest.required}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      ) : rest.type === 'password' ? (
        <PasswordInput {...common} {...rest} large={large} />
      ) : (
        <Input {...common} {...rest} large={large} defaultValue={value} />
      )}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {errors.length ? (
        <ul id={`${id}-error`} className="text-sm text-danger">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** The submit button; while the action runs (with JavaScript) it cannot be pressed twice. */
export function Submit({
  children,
  variant = 'primary',
}: {
  children: ReactNode;
  variant?: ButtonVariant;
}) {
  const { pending } = useFormStatus();
  const { large } = useContext(Answer);
  return (
    <Button
      type="submit"
      variant={variant}
      size={large ? 'lg' : 'md'}
      disabled={pending}
      className={large ? 'mt-1 w-full' : 'self-start'}
    >
      {children}
    </Button>
  );
}

/**
 * A password field with a show / hide button. The button needs JavaScript, so it appears
 * only once the page is hydrated; until then (and without JavaScript) the field is a plain
 * password field — nothing is missing, nothing moves (the room for it is kept).
 */
function PasswordInput({
  large,
  className,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { large: boolean }) {
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => setReady(true), []);
  const Icon = shown ? EyeOffIcon : EyeIcon;
  return (
    <span className="relative flex">
      <Input
        {...rest}
        type={shown ? 'text' : 'password'}
        large={large}
        className={cx(large ? 'pr-12' : 'pr-10', className)}
      />
      {ready ? (
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label="Show the password"
          aria-pressed={shown}
          aria-controls={rest.id}
          className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-r-md text-muted hover:text-text"
        >
          <Icon />
        </button>
      ) : null}
    </span>
  );
}
