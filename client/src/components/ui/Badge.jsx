const TONES = {
  neutral: 'bg-surface-alt text-ink-muted border-line',
  primary: 'bg-primary-soft text-primary border-primary/20',
  success: 'bg-success-soft text-success border-success/20',
  warning: 'bg-warning-soft text-warning border-warning/20',
  danger: 'bg-danger-soft text-danger border-danger/20',
  info: 'bg-info-soft text-info border-info/20',
};

/** Small status label. */
export function Badge({ tone = 'neutral', children }) {
  return (
    <span className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[12px] font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
