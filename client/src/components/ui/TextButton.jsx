import { ICON } from './iconSizes.js';

/** A small link-style action inside text, e.g. "Change" next to a value. Keyboard and screen-reader friendly. */
export function TextButton({ icon: Icon, children, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="inline-flex items-center gap-1 rounded-sm text-small font-medium text-primary underline-offset-2 transition-colors hover:text-primary-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary max-sm:min-h-touch"
    >
      {Icon && <Icon size={ICON.inline} aria-hidden="true" />}
      {children}
    </button>
  );
}
