import { useId } from 'react';
import { motion } from 'framer-motion';
import { renderIcon } from './renderIcon.jsx';

/**
 * Stage 20 (mockup v2): a panel box with 10px corners; the chosen option is an ink pill with page-coloured text.
 * A choice of two or three views as one pill row, e.g. Cards / Table (Amendment 7.2-B). Real buttons with
 * aria-pressed inside a labelled group, so screen readers hear which one is on. 32px (44px on phones).
 * Stage 18H: the chosen option sits on a white pill that slides between options (Framer Motion; instant with
 * reduced motion), like the workspace switch.
 * @param {{ label: string, value: string, onChange: (value: string) => void,
 *           options: { value: string, label: string, icon?: import('react').ElementType }[] }} props
 *   `label` names the group for screen readers ("Show tasks as").
 */
export function Segmented({ label, value, onChange, options }) {
  const pillId = useId();
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 gap-0.5 rounded-[10px] border border-line bg-surface p-[3px]"
    >
      {options.map(({ value: optionValue, label: optionLabel, icon }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(optionValue)}
            className={`relative flex h-[28px] items-center gap-1.5 rounded-[7px] px-3 text-[12px] font-semibold whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
              active ? 'text-app' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${pillId}`}
                aria-hidden="true"
                className="absolute inset-0 rounded-[7px] bg-ink"
              />
            )}
            {icon && <span className="relative flex">{renderIcon(icon, { size: 16 })}</span>}
            <span className="relative">{optionLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
