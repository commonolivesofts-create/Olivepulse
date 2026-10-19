/**
 * A choice of two or three views as one pill row, e.g. Cards / Table (Amendment 7.2-B). Real buttons with
 * aria-pressed inside a labelled group, so screen readers hear which one is on. 32px (44px on phones).
 * @param {{ label: string, value: string, onChange: (value: string) => void,
 *           options: { value: string, label: string, icon?: import('react').ElementType }[] }} props
 *   `label` names the group for screen readers ("Show tasks as").
 */
export function Segmented({ label, value, onChange, options }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex shrink-0 rounded-full border border-line bg-surface p-0.5"
    >
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(optionValue)}
            className={`flex h-segment items-center gap-1.5 rounded-full px-3 text-small font-medium whitespace-nowrap transition-colors max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
              active ? 'bg-primary-soft text-primary' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {Icon && <Icon aria-hidden="true" className="size-3.5" />}
            {optionLabel}
          </button>
        );
      })}
    </div>
  );
}
