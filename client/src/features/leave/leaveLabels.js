import { formatDate } from '../../utils/format.js';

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

export const REQUEST_STATUS = {
  PENDING: { label: 'Waiting for approval', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};
export const PART_LABEL = { FULL: 'Full day', FIRST_HALF: 'First half', SECOND_HALF: 'Second half' };

/** "7 Dec – 8 Dec 2026 (first half)" style period text. */
export function periodText(r) {
  const from = `${formatDate(r.fromDate)}${r.fromPart === 'SECOND_HALF' ? ` (${PART_LABEL.SECOND_HALF.toLowerCase()})` : ''}`;
  if (r.fromDate === r.toDate) {
    return r.toPart === 'FIRST_HALF' ? `${formatDate(r.fromDate)} (${PART_LABEL.FIRST_HALF.toLowerCase()})` : from;
  }
  return `${from} – ${formatDate(r.toDate)}${r.toPart === 'FIRST_HALF' ? ` (${PART_LABEL.FIRST_HALF.toLowerCase()})` : ''}`;
}
