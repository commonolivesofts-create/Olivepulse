import { LoaderCircle } from 'lucide-react';
import { buttonClasses } from './buttonStyles.js';

/**
 * Shared button. 38px (44px on phones), 10px radius, shadowless with a thin border.
 * Icon-only buttons must have a `label` (read by screen readers and shown as a tooltip).
 * @param {{ variant?: 'primary'|'secondary'|'ghost'|'danger', loading?: boolean, icon?: import('react').ElementType,
 *           iconOnly?: boolean, label?: string } & import('react').ButtonHTMLAttributes<HTMLButtonElement>} props
 */
export function Button({
  variant = 'primary',
  loading = false,
  icon: Icon,
  iconOnly = false,
  label,
  className = '',
  children,
  disabled,
  ...rest
}) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      className={buttonClasses({ variant, iconOnly, className })}
      {...rest}
    >
      {loading ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}
      {!iconOnly && children}
      {loading && <span className="sr-only">Loading</span>}
    </button>
  );
}
