import { useId } from 'react';

/** Border, colours and focus ring shared by every text control (10px radius, 3:1 border). */
const fieldClassName =
  'w-full rounded-lg border bg-surface px-3 text-ink placeholder:text-ink-muted ' +
  'transition-colors hover:border-ink-muted focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ' +
  'disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-surface-alt disabled:text-ink-muted';

/** Single-line inputs and selects: 38px high (44px on phones). */
export const inputClassName = `h-control max-sm:h-touch ${fieldClassName}`;

/** Multi-line text areas: grow with their rows instead of the fixed control height. */
const textareaClassName = `${fieldClassName} min-h-20 resize-y py-2 leading-relaxed`;

/**
 * Label + input + hint/error, wired together for screen readers.
 * @param {{ label: string, error?: string, hint?: string, children?: (props: object) => import('react').ReactNode }
 *   & import('react').InputHTMLAttributes<HTMLInputElement>} props
 *   Pass `children` as a render function to replace the plain input (e.g. PasswordField).
 */
export function TextField({ label, error, hint, id, className = '', multiline = false, children, ...inputProps }) {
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
      <label htmlFor={inputId} className="mb-1.5 block font-medium text-ink">
        {label}
      </label>
      {children ? children(controlProps) : <input {...controlProps} />}
      {hint && !error && (
        <p id={hintId} className="mt-1 text-[13px] text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-[13px] text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
