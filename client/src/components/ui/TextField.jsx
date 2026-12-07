import { useId } from 'react';
import { CircleAlert } from './symbols.jsx';
import { ICON } from './iconSizes.js';

/**
 * Border, colours and focus ring shared by every text control (3:1 border). Inputs, selects and text areas keep
 * 7px corners; the search box is a pill (Grove, Stage 16C).
 * Focus: the border turns navy and a 1px outline hugs it, so the field reads as one crisp 2px ring.
 * A field with an error keeps a red border and gets a red ring.
 */
const fieldClassName =
  'peer w-full border bg-surface-alt px-3 text-[13px] text-ink placeholder:text-ink-faint ' +
  'transition-[border-color,outline-color,background-color,box-shadow] duration-200 hover:border-ink-muted ' +
  'focus-visible:border-primary focus-visible:outline-1 focus-visible:outline-offset-0 focus-visible:outline-primary ' +
  'aria-invalid:hover:border-danger aria-invalid:focus-visible:border-danger aria-invalid:focus-visible:outline-danger ' +
  'disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-surface-alt disabled:text-ink-muted';

/** Single-line inputs and selects: 32px high (44px on phones). */
export const inputClassName = `h-control max-sm:h-touch rounded-[10px] ${fieldClassName}`;

/** The search box: a pill, like the search in the top bar. */
export const searchInputClassName = `h-control max-sm:h-touch rounded-[12px] ${fieldClassName}`;

/** Multi-line text areas: grow with their rows instead of the fixed control height. */
const textareaClassName = `${fieldClassName} min-h-16 resize-y rounded-sm py-2 leading-relaxed`;

/** Label above a field (13px, medium). */
export const labelClassName = 'mb-1.5 block text-[12.5px] font-medium text-ink-muted';

/** Help text under a field. */
export function FieldHint({ id, children }) {
  return (
    <p id={id} className="mt-1 text-caption text-ink-muted">
      {children}
    </p>
  );
}

/** Error under a field, with an icon so it is not told by colour alone. */
export function FieldError({ id, children }) {
  return (
    <p id={id} className="mt-1 flex items-start gap-1.5 text-small text-danger-text">
      <CircleAlert size={ICON.inline} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Label + input + hint/error, wired together for screen readers.
 * @param {{ label: string, error?: string, hint?: string, children?: (props: object) => import('react').ReactNode }
 *   & import('react').InputHTMLAttributes<HTMLInputElement>} props
 *   Pass `children` as a render function to replace the plain input (e.g. PasswordField).
 *   `hideLabel` keeps the label for screen readers only (inputs inside a table row, where the column names it).
 */
export function TextField({
  label,
  hideLabel = false,
  error,
  hint,
  id,
  className = '',
  multiline = false,
  children,
  ...inputProps
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  const controlProps = {
    id: inputId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
    className: `${multiline ? textareaClassName : inputClassName} ${error ? 'border-danger' : 'border-field'}`,
    ...inputProps,
  };

  return (
    <div className={className}>
      <label htmlFor={inputId} className={hideLabel ? 'sr-only' : labelClassName}>
        {label}
      </label>
      {children ? children(controlProps) : <input {...controlProps} />}
      {hint && !error && <FieldHint id={hintId}>{hint}</FieldHint>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}
