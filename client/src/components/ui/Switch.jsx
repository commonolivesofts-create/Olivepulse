import { useId } from 'react';
import { renderIcon } from './renderIcon.jsx';

/**
 * Stage 21F — an on/off switch (mockup "Modules" toggles): a 44 × 26 track in the accent when on, the knob slides.
 * A real button with role="switch" and aria-checked; the label (and the description, via aria-describedby) name it.
 * Without `icon` it is a compact row: label and description on the left, the switch on the right.
 * @param {{ label: string, description?: import('react').ReactNode, checked: boolean,
 *           onChange: (next: boolean) => void, disabled?: boolean, icon?: string | import('react').ElementType }} props
 */
export function Switch({ label, description, checked, onChange, disabled = false, icon }) {
  const labelId = useId();
  const descId = useId();
  return (
    <div className="flex items-center gap-3">
      {icon && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-surface-alt text-primary">
          {renderIcon(icon, { size: 19 })}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p id={labelId} className="text-[13.5px] font-semibold text-ink">
          {label}
        </p>
        {description && (
          <p id={descId} className="mt-0.5 text-[12px] leading-snug text-ink-muted">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`flex h-[26px] w-[44px] shrink-0 items-center rounded-full p-[3px] transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 ${
          checked ? 'bg-fill' : 'bg-line-strong'
        }`}
      >
        <span
          aria-hidden="true"
          className={`size-5 rounded-full shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-transform duration-200 motion-reduce:transition-none ${
            checked ? 'translate-x-[18px] bg-on-fill' : 'translate-x-0 bg-surface'
          }`}
        />
      </button>
    </div>
  );
}
