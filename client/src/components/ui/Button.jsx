import { Icon as Symbol } from './Icon.jsx';
import { renderIcon } from './renderIcon.jsx';
import { buttonClasses } from './buttonStyles.js';

/**
 * Shared button: a pill, 38px (44px on phones), shadowless with a thin border; icon-only buttons are circles.
 * Icon-only buttons must have a `label` (read by screen readers and shown as a tooltip).
 * Stage 20: `icon` is a Material Symbols name ("add") or an icon component from symbols.jsx.
 * @param {{ variant?: 'primary'|'ink'|'secondary'|'ghost'|'danger', loading?: boolean, icon?: string | import('react').ElementType,
 *           iconOnly?: boolean, label?: string } & import('react').ButtonHTMLAttributes<HTMLButtonElement>} props
 */
export function Button({
  variant = 'primary',
  loading = false,
  icon,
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
      {loading ? (
        <Symbol name="progress_activity" size={18} className="animate-spin" />
      ) : (
        renderIcon(icon, { size: 18 })
      )}
      {!iconOnly && children}
      {loading && <span className="sr-only">Loading</span>}
    </button>
  );
}
