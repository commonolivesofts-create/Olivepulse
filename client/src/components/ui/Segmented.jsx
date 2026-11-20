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
      className="inline-flex shrink-0 rounded-full border border-line bg-surface-alt/70 p-0.5"
    >
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon }) => {
        const active = optionValue === value;
        return (
          <button
            key={optionValue}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(optionValue)}
            className={`flex h-segment items-center gap-1.5 rounded-full px-3 text-small font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 max-sm:h-touch focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary ${
              active
                ? 'bg-surface text-ink shadow-[0_1px_3px_color-mix(in_srgb,var(--color-scrim)_14%,transparent)]'
                : 'text-ink-muted hover:text-ink'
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
