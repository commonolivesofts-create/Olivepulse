import { Check, Lock } from './symbols.jsx';
import { ICON } from './iconSizes.js';

/**
 * Accessible checkbox: a real <input type="checkbox"> drawn as a 20px box (44px tap area on phones).
 * `locked` shows a lock instead and cannot be changed; `lockedReason` explains why (tooltip + screen readers).
 * @param {{ checked: boolean, onChange?: (checked: boolean) => void, label: string, hideLabel?: boolean,
 *           locked?: boolean, lockedReason?: string, changed?: boolean }} props
 */
export function Checkbox({
  checked,
  onChange,
  label,
  hideLabel = false,
  locked = false,
  lockedReason,
  changed = false,
}) {
  return (
    <label
      title={locked ? lockedReason : undefined}
      className={`inline-flex items-center gap-2 max-sm:min-h-touch ${locked ? 'cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span className="relative inline-flex size-check shrink-0">
        <input
          type="checkbox"
          checked={checked}
          disabled={locked}
          onChange={(e) => onChange?.(e.target.checked)}
          className="peer absolute inset-0 m-0 cursor-[inherit] appearance-none rounded-sm border border-field bg-surface transition-[background-color,border-color,scale] checked:border-fill-press checked:bg-fill hover:border-ink-muted checked:hover:border-fill-press checked:hover:bg-fill-hover active:scale-90 motion-reduce:active:scale-100 disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:border-line-strong disabled:bg-surface-alt disabled:checked:border-primary/40 disabled:checked:bg-primary-soft"
        />
        {checked && !locked && (
          <Check
            size={ICON.inline}
            strokeWidth={3}
            className="pointer-events-none absolute inset-0 m-auto text-on-fill"
            aria-hidden="true"
          />
        )}
        {locked && (
          <Lock
            size={ICON.inline}
            className={`pointer-events-none absolute inset-0 m-auto ${checked ? 'text-primary' : 'text-ink-muted'}`}
            aria-hidden="true"
          />
        )}
        {changed && (
          <span
            className="pointer-events-none absolute -top-1 -right-1 size-2 rounded-full bg-accent"
            aria-hidden="true"
          />
        )}
      </span>
      <span className={hideLabel ? 'sr-only' : 'text-ink'}>
        {label}
        {locked && lockedReason ? ` (${checked ? 'on' : 'off'}, ${lockedReason})` : ''}
        {changed ? ' (changed)' : ''}
      </span>
    </label>
  );
}
