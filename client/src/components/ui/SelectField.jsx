import { useId } from 'react';
import { SelectMenu } from './SelectMenu.jsx';
import { TextField, inputClassName } from './TextField.jsx';

/**
 * Labelled dropdown. Options: [{ value, label }]. Stage 18G: drawn with SelectMenu (a modern floating list) — the
 * hidden native select keeps `name`, `value`, `required` and `onChange` exactly as before.
 * @param {{ label: string, options: { value: string|number, label: string }[], placeholder?: string, error?: string,
 *           hint?: string, name?: string, value?: string|number, defaultValue?: string|number,
 *           onChange?: (event: Event) => void, disabled?: boolean, required?: boolean }} props
 */
export function SelectField({ options, placeholder, ...props }) {
  return (
    <TextField {...props}>
      {(controlProps) => (
        <SelectMenu
          {...controlProps}
          className={`${controlProps.className} shadow-[0_1px_2px_var(--color-glass-shadow)]`}
          options={options}
          placeholder={placeholder}
        />
      )}
    </TextField>
  );
}

/**
 * Compact dropdown for filter bars (the label is given to screen readers only). The label is linked by id, so the
 * accessible name is just the label ("Period"), not the label plus every option (5D-2).
 */
export function FilterSelect({ label, options, value, onChange }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <SelectMenu
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        options={options}
        className={`${inputClassName} border-field shadow-[0_1px_2px_var(--color-glass-shadow)] sm:w-auto sm:min-w-[9rem]`}
      />
    </div>
  );
}
