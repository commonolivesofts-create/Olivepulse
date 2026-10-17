import { RadioCards } from '../../components/ui/RadioCards.jsx';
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
  return (
    <RadioCards
      legend="Daily report requirement"
      options={CHOICES}
      value={value}
      onChange={onChange}
      disabled={disabled}
      error={error}
    >
      <p className="mt-2 text-small text-ink" aria-live="polite">
        <span className="text-ink-muted">Effective: </span>
        {effectiveText(value, companyDefault)}
      </p>
    </RadioCards>
  );
}
