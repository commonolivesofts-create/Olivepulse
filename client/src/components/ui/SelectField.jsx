import { TextField, inputClassName } from './TextField.jsx';

/**
 * Labelled <select>. Options: [{ value, label }].
 * @param {{ label: string, options: { value: string|number, label: string }[], placeholder?: string, error?: string, hint?: string }
 *   & import('react').SelectHTMLAttributes<HTMLSelectElement>} props
 */
export function SelectField({ options, placeholder, ...props }) {
  return (
    <TextField {...props}>
      {({ className, ...controlProps }) => (
        <select {...controlProps} className={`${className} pr-8`}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </TextField>
  );
}

/** Compact unlabelled select for filter bars (the label is given to screen readers only). */
export function FilterSelect({ label, options, value, onChange }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputClassName} border-line-strong pr-8 sm:w-auto`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
