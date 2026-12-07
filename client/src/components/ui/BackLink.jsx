import { Link } from 'react-router';
import { ArrowLeft } from './symbols.jsx';
import { ICON } from './iconSizes.js';

/** "← Employees" link above a page title. */
export function BackLink({ to, children }) {
  return (
    <Link
      to={to}
      className="mb-3 inline-flex min-h-touch items-center gap-1.5 rounded-md text-small font-medium text-ink-muted hover:text-primary sm:min-h-0"
    >
      <ArrowLeft size={ICON.inline} aria-hidden="true" />
      {children}
    </Link>
  );
}
