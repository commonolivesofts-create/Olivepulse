const TONES = {
  neutral: 'bg-surface-alt text-ink-muted',
  primary: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
  info: 'bg-info-soft text-info',
};

/**
 * Small status label (Grove, Stage 16C): a pill with a dot in the status colour, so the state reads by shape as
 * well as by colour. For a code use Tag or CodeChip.
 */
export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-caption leading-4 font-semibold whitespace-nowrap ${TONES[tone]}`}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}
