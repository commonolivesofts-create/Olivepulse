import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

const TONES = {
  error: { icon: CircleAlert, className: 'border-danger/30 bg-danger-soft text-danger', role: 'alert' },
  success: { icon: CircleCheck, className: 'border-success/30 bg-success-soft text-success', role: 'status' },
  warning: { icon: TriangleAlert, className: 'border-warning/30 bg-warning-soft text-warning', role: 'status' },
  info: { icon: Info, className: 'border-info/30 bg-info-soft text-info', role: 'status' },
};

/**
 * Inline message box. Errors are announced immediately to screen readers (role="alert").
 * @param {{ tone?: keyof TONES, title?: string, children?: import('react').ReactNode, className?: string }} props
 */
export function Alert({ tone = 'info', title, children, className = '' }) {
  const { icon: Icon, className: toneClass, role } = TONES[tone];
  return (
    <div role={role} className={`flex gap-2.5 rounded-md border px-3 py-2.5 text-[13px] ${toneClass} ${className}`}>
      <Icon size={16} strokeWidth={2} className="mt-px shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink">{children}</div>}
      </div>
    </div>
  );
}
