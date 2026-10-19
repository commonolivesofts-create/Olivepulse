import { useId } from 'react';
import { FieldError } from './TextField.jsx';

/**
 * A choice of one option, drawn as cards side by side (stacked on phones). Real radio buttons inside a
 * fieldset, so arrow keys, Tab and screen readers work as usual; the whole card is the click target.
 * Options: [{ value, label, help? }]. `children` is shown under the cards (e.g. what the choice means).
 * @param {{ legend: string, options: { value: string, label: string, help?: string }[], value: string,
 *           onChange: (value: string) => void, disabled?: boolean, error?: string,
 *           children?: import('react').ReactNode }} props
 */
export function RadioCards({ legend, options, value, onChange, disabled = false, error, children }) {
  const name = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 text-small font-medium text-ink">{legend}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {options.map((option) => {
          const selected = value === option.value;
          return (
            <label
              key={option.value}
              className={`flex cursor-pointer gap-2.5 rounded-xl border px-3.5 py-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70 ${
                selected
                  ? 'border-primary bg-primary-soft'
                  : 'border-field bg-surface hover:border-ink-muted hover:bg-surface-alt'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="mt-0.5 size-4 shrink-0 cursor-[inherit] appearance-none rounded-full border border-field bg-surface transition-[border-color,border-width] checked:border-[5px] checked:border-primary focus-visible:outline-none"
              />
              <span>
                <span className="block font-medium text-ink">{option.label}</span>
                {option.help && <span className="block text-caption text-ink-muted">{option.help}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {children}
      {error && <FieldError>{error}</FieldError>}
    </fieldset>
  );
}
