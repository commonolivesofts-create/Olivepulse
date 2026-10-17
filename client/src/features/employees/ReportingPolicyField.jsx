import { useId } from 'react';
import { effectiveText } from './reportingPolicy.js';

const CHOICES = [
  { value: 'INHERIT', label: 'Inherit', help: 'Follow the company default' },
  { value: 'REQUIRED', label: 'Required', help: 'Must submit a daily report' },
  { value: 'EXEMPT', label: 'Exempt', help: 'No daily reports or reminders' },
];

/**
 * Inherit / Required / Exempt choice with the effective result spelled out.
 * @param {{ value: string, onChange: (value: string) => void, companyDefault: boolean, disabled?: boolean, error?: string }} props
 */
export function ReportingPolicyField({ value, onChange, companyDefault, disabled = false, error }) {
  const name = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 font-medium text-ink">Daily report requirement</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {CHOICES.map((choice) => (
          <label
            key={choice.value}
            className={`flex cursor-pointer gap-2 rounded-lg border px-3 py-2 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${
              value === choice.value ? 'border-primary bg-primary-soft' : 'border-field bg-surface hover:bg-surface-alt'
            } ${disabled ? 'cursor-not-allowed opacity-70' : ''}`}
          >
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={value === choice.value}
              onChange={() => onChange(choice.value)}
              className="mt-0.5 accent-primary"
            />
            <span>
              <span className="block font-medium text-ink">{choice.label}</span>
              <span className="block text-[12px] text-ink-muted">{choice.help}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-[13px] text-ink" aria-live="polite">
        <span className="text-ink-muted">Effective: </span>
        {effectiveText(value, companyDefault)}
      </p>
      {error && <p className="mt-1 text-[13px] text-danger-text">{error}</p>}
    </fieldset>
  );
}
