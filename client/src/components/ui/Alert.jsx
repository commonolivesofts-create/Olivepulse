import { CircleAlert, CircleCheck, Info, TriangleAlert } from './symbols.jsx';

const TONES = {
  error: { icon: CircleAlert, box: 'border-danger/35 bg-danger-soft', title: 'text-danger-text', role: 'alert' },
  success: { icon: CircleCheck, box: 'border-success/35 bg-success-soft', title: 'text-success-text', role: 'status' },
  warning: {
    icon: TriangleAlert,
    box: 'border-warning/35 bg-warning-soft',
    title: 'text-warning-text',
    role: 'status',
  },
  info: { icon: Info, box: 'border-info/35 bg-info-soft', title: 'text-info', role: 'status' },
};

/**
 * Inline message box. Errors are announced immediately to screen readers (role="alert").
 * @param {{ tone?: keyof TONES, title?: string, children?: import('react').ReactNode, className?: string }} props
 */
export function Alert({ tone = 'info', title, children, className = '' }) {
  const { icon: Icon, box, title: titleClass, role } = TONES[tone];
  return (
    <div role={role} className={`flex h-fit gap-2.5 rounded-xl border px-3.5 py-3 text-small ${box} ${className}`}>
      <Icon className={`mt-px shrink-0 ${titleClass}`} aria-hidden="true" />
      <div className="min-w-0">
        {title && <p className={`font-semibold ${titleClass}`}>{title}</p>}
        {children && <div className="text-ink">{children}</div>}
      </div>
    </div>
  );
}
