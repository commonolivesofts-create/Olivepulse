const TONES = {
  neutral: 'bg-surface-alt text-ink-muted border-line-strong',
  primary: 'bg-primary-soft text-primary border-primary/25',
  success: 'bg-success-soft text-success-text border-success/25',
  warning: 'bg-warning-soft text-warning-text border-warning/25',
  danger: 'bg-danger-soft text-danger-text border-danger/25',
  info: 'bg-info-soft text-info border-info/25',
};

/** Small status label: a pill in monospace, like the tags of the reference (Amendment 7.2-B). */
export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-overline leading-4 font-medium whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
