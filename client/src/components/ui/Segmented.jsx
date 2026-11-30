import { useId } from 'react';
import { motion } from 'framer-motion';

/**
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
      className="inline-flex shrink-0 rounded-full border border-line bg-surface-alt p-0.5"
    >
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(optionValue)}
            className={`relative flex h-segment items-center gap-1.5 rounded-full px-3 text-small font-medium whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
              active ? 'text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`segmented-${pillId}`}
                aria-hidden="true"
                className="absolute inset-0 rounded-full bg-surface shadow-[0_1px_3px_var(--color-glass-shadow),0_4px_10px_-4px_var(--color-glass-shadow)]"
              />
            )}
            {Icon && <Icon aria-hidden="true" className="relative size-3.5" />}
            <span className="relative">{optionLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
