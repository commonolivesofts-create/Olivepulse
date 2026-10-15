import { useId } from 'react';

export const inputClassName =
  'h-control w-full rounded-md border bg-surface px-3 text-ink placeholder:text-ink-muted/70 focus-visible:border-primary disabled:bg-surface-alt disabled:text-ink-muted';

/**
 * Label + input + hint/error, wired together for screen readers.
 * @param {{ label: string, error?: string, hint?: string, children?: (props: object) => import('react').ReactNode }
 *   & import('react').InputHTMLAttributes<HTMLInputElement>} props
 *   Pass `children` as a render function to replace the plain input (e.g. PasswordField).
 */
export function TextField({ label, error, hint, id, className = '', children, ...inputProps }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  const controlProps = {
    id: inputId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
    className: `${inputClassName} ${error ? 'border-danger' : 'border-line-strong'}`,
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
        <p id={errorId} className="mt-1 text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
