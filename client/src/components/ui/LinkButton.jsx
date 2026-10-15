import { Link } from 'react-router';

const VARIANTS = {
  primary: 'border-primary bg-primary text-white hover:bg-primary-hover hover:border-primary-hover',
  secondary: 'border-line-strong bg-surface text-ink hover:bg-surface-alt',
};

/** A router link that looks like a Button (for navigation actions such as "New employee"). */
export function LinkButton({ to, variant = 'secondary', icon: Icon, children, className = '', ...rest }) {
  return (
    <Link
      to={to}
      className={`inline-flex h-control items-center justify-center gap-2 rounded-md border px-3.5 font-medium transition-colors ${VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {Icon && <Icon size={16} strokeWidth={2} aria-hidden="true" />}
      {children}
    </Link>
  );
}
