const TONES = {
  neutral: 'bg-surface-alt text-ink-muted border-line-strong',
  primary: 'bg-primary-soft text-primary border-primary/25',
  success: 'bg-success-soft text-success-text border-success/25',
  warning: 'bg-warning-soft text-warning-text border-warning/25',
  danger: 'bg-danger-soft text-danger-text border-danger/25',
  info: 'bg-info-soft text-info border-info/25',
};

/** Small status label: a rounded pill (approved exception to the 6–10px radius rule). */
export function Badge({ tone = 'neutral', children }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-caption leading-4 font-medium whitespace-nowrap ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}
