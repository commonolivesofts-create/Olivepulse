import { LoaderCircle } from 'lucide-react';

const VARIANTS = {
  primary: 'border-primary bg-primary text-white hover:bg-primary-hover hover:border-primary-hover',
  secondary: 'border-line-strong bg-surface text-ink hover:bg-surface-alt',
  danger: 'border-danger bg-surface text-danger hover:bg-danger-soft',
  ghost: 'border-transparent bg-transparent text-ink-muted hover:bg-surface-alt hover:text-ink',
};

/**
 * Shared button. Compact 38px height (36–40px rule), shadowless, thin border.
 * @param {{ variant?: keyof VARIANTS, loading?: boolean, icon?: import('react').ElementType } & import('react').ButtonHTMLAttributes<HTMLButtonElement>} props
 */
export function Button({
  variant = 'primary',
  loading = false,
  icon: Icon,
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
      className={`inline-flex h-control items-center justify-center gap-2 rounded-md border px-3.5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <LoaderCircle size={16} strokeWidth={2} className="animate-spin" aria-hidden="true" />
      ) : (
        Icon && <Icon size={16} strokeWidth={2} aria-hidden="true" />
      )}
      {children}
    </button>
  );
}
