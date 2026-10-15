import { SelectField } from '../../components/ui/SelectField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchManagerOptions } from './employeesApi.js';

const loadManagers = (signal) => fetchManagerOptions(signal);
const ROLE_NAMES = { ADMIN: 'Admin', MANAGER: 'Manager' };

/**
 * Dropdown of people who can be a reporting manager: active Managers and Admins in your scope (D-17).
 * The server re-checks every rule, including "no loops".
 * @param {{ value: string, onChange: (value: string) => void, excludeIds?: number[], allowNone?: boolean,
 *           label?: string, error?: string, hint?: string, required?: boolean }} props
 */
export function ManagerSelect({
  value,
  onChange,
  excludeIds = [],
  allowNone = false,
  label = 'Reporting manager',
  error,
  hint,
}) {
  const { data, error: loadError, loading } = useApiData(loadManagers);
  const options = (data ?? [])
    .filter((option) => !excludeIds.includes(option.id))
    .map((option) => ({
      value: String(option.id),
      label: `${option.displayName} · ${option.employeeCode} · ${ROLE_NAMES[option.roleCode] ?? option.roleCode}`,
    }));

  return (
    <SelectField
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      options={options}
      placeholder={loading ? 'Loading…' : allowNone ? 'No manager (top of the company)' : 'Choose a manager…'}
      disabled={loading}
      error={error ?? (loadError ? 'Could not load managers.' : undefined)}
      hint={hint}
    />
  );
}
