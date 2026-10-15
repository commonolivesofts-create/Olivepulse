import { ChevronDown } from 'lucide-react';
import { TextField, inputClassName } from './TextField.jsx';

function SelectChevron() {
  return (
    <ChevronDown
      className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted"
      aria-hidden="true"
    />
  );
}

/**
 * Labelled <select>. Options: [{ value, label }].
 * @param {{ label: string, options: { value: string|number, label: string }[], placeholder?: string, error?: string, hint?: string }
 *   & import('react').SelectHTMLAttributes<HTMLSelectElement>} props
 */
export function SelectField({ options, placeholder, ...props }) {
  return (
    <TextField {...props}>
      {({ className, ...controlProps }) => (
        <div className="relative">
          <select {...controlProps} className={`${className} appearance-none pr-9`}>
            {placeholder !== undefined && <option value="">{placeholder}</option>}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <SelectChevron />
        </div>
      )}
    </TextField>
  );
}

/** Compact select for filter bars (the label is given to screen readers only). */
export function FilterSelect({ label, options, value, onChange }) {
  return (
    <label className="relative block">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClassName} appearance-none border-field pr-9 sm:w-auto`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <SelectChevron />
    </label>
  );
}
