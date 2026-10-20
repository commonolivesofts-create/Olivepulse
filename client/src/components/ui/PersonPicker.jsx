import { useState } from 'react';
import { SearchInput } from './SearchInput.jsx';
import { SelectChevron } from './SelectField.jsx';
import { TextField } from './TextField.jsx';

const matches = (option, text) => !text || option.label.toLocaleLowerCase().includes(text.toLocaleLowerCase());

/**
 * A searchable person choice with groups (D-93), e.g. "Team members" and "All employees". It is a real <select>
 * (keyboard and screen readers work as everywhere) with a search box above it that narrows the list; the chosen
 * person always stays in the list.
 * @param {{ label: string, value: string, onChange: (value: string) => void,
 *           groups: { label?: string, options: { value: string, label: string }[] }[],
 *           placeholder?: string, hint?: string, error?: string, disabled?: boolean, className?: string }} props
 */
export function PersonPicker({ label, value, onChange, groups, placeholder = 'Choose a person…', ...props }) {
  const [filter, setFilter] = useState('');
  const shown = groups
    .map((group) => ({ ...group, options: group.options.filter((o) => matches(o, filter) || o.value === value) }))
    .filter((group) => group.options.length > 0);
  const total = groups.reduce((sum, group) => sum + group.options.length, 0);

  return (
    <TextField label={label} value={value} onChange={(event) => onChange(event.target.value)} {...props}>
      {({ className, ...controlProps }) => (
        <div className="flex flex-col gap-2">
          {total > 8 && (
            <SearchInput value={filter} onChange={setFilter} label={`Search ${label}`} placeholder="Search by name…" />
          )}
          <div className="relative">
            <select {...controlProps} className={`${className} appearance-none pr-9`}>
              <option value="">{shown.length === 0 && filter ? 'Nobody matches the search' : placeholder}</option>
              {shown.map((group) =>
                group.label ? (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ) : (
                  group.options.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))
                ),
              )}
            </select>
            <SelectChevron />
          </div>
        </div>
      )}
    </TextField>
  );
}
