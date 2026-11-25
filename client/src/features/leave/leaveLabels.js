export const ACCRUAL_CYCLES = [
  { value: 'YEARLY', label: 'Yearly (all at the start of the year)' },
  { value: 'MONTHLY', label: 'Monthly (a twelfth each month)' },
  { value: 'NONE', label: 'No automatic credit' },
];
export const cycleLabel = (value) => ACCRUAL_CYCLES.find((c) => c.value === value)?.label.split(' (')[0] ?? value;

export const ENTRY_TYPES = {
  OPENING: 'Opening balance',
  ACCRUAL: 'Credit',
  CARRY_FORWARD: 'Carried forward',
  EXPIRY: 'Expired',
  USE: 'Leave taken',
  REVERSAL: 'Leave given back',
  ADJUSTMENT: 'Adjustment',
};

/** Days as "1.5", without trailing zeros; null as a dash. */
export const days = (n) => (n == null ? '—' : String(Math.round(n * 100) / 100));

const thisYear = new Date().getFullYear();
export const YEAR_OPTIONS = [thisYear - 1, thisYear, thisYear + 1].map((y) => ({ value: String(y), label: String(y) }));
export const currentYear = () => String(thisYear);
