/** Labels shared by the payroll screens (Stage 10). */
export const COMPONENT_KINDS = [
  { value: 'EARNING', label: 'Earning' },
  { value: 'DEDUCTION', label: 'Deduction' },
  { value: 'EMPLOYER_CONTRIBUTION', label: 'Employer contribution' },
];
export const NATURES = [
  { value: 'FIXED', label: 'Fixed every month' },
  { value: 'VARIABLE', label: 'Variable' },
];
export const CALC_METHODS = [
  { value: 'FIXED', label: 'Fixed amount' },
  { value: 'PERCENT', label: 'Percent' },
  { value: 'FORMULA', label: 'Formula' },
  { value: 'BALANCE', label: 'Balance of the gross' },
];
export const CHANGE_TYPES = [
  { value: 'INITIAL', label: 'Initial salary' },
  { value: 'INCREASE', label: 'Increase' },
  { value: 'DECREASE', label: 'Decrease' },
  { value: 'PROMOTION', label: 'Promotion' },
  { value: 'CORRECTION', label: 'Correction' },
];
export const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

const find = (list, value) => list.find((o) => o.value === value)?.label ?? value;
export const kindLabel = (v) => find(COMPONENT_KINDS, v);
export const methodLabel = (v) => find(CALC_METHODS, v);
export const changeLabel = (v) => find(CHANGE_TYPES, v);

/** How a structure line is calculated, in words. */
export function lineRule(line) {
  if (line.calcMethod === 'FIXED') return `Fixed ${line.amount ?? 0}`;
  if (line.calcMethod === 'PERCENT') return `${line.percent ?? 0}% of ${line.percentOfCode ?? 'the gross'}`;
  if (line.calcMethod === 'FORMULA') return line.formula;
  return 'Whatever is left of the gross';
}

export const thisMonth = () => new Date().toISOString().slice(0, 7);

/* Stage 10B */
export const DIVISOR_METHODS = [
  { value: 'CALENDAR_DAYS', label: 'Days in the month (28–31)' },
  { value: 'FIXED_DAYS', label: 'A fixed number of days' },
  { value: 'WORKING_DAYS', label: 'Working days of the month' },
];
export const ROUNDING = [
  { value: 'NONE', label: 'No rounding (paise)' },
  { value: 'NEAREST_RUPEE', label: 'Net pay to the nearest rupee' },
];
export const STATUTORY_TYPES = [
  { value: 'PF', label: 'Provident fund (PF)' },
  { value: 'ESIC', label: 'ESIC' },
  { value: 'PT', label: 'Professional tax (PT)' },
  { value: 'LWF', label: 'Labour welfare fund (LWF)' },
  { value: 'OTHER', label: 'Other' },
];
export const SLAB_TYPES = ['PT', 'LWF'];
export const PENALTY_TYPES = [
  { value: 'LATE', label: 'Late arrival' },
  { value: 'EARLY', label: 'Early departure' },
  { value: 'SHORT_HOURS', label: 'Short hours' },
];
export const PENALTY_METHODS = [
  { value: 'NONE', label: 'No deduction' },
  { value: 'PER_MINUTE', label: 'Per minute' },
  { value: 'FIXED_PER_DAY', label: 'A fixed amount per day' },
  { value: 'HALF_DAY_AFTER_N', label: 'Half a day after every N times' },
  { value: 'FULL_DAY_AFTER_N', label: 'A full day after every N times' },
];
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
].map((label, i) => ({ value: String(i + 1), label }));
export const divisorLabel = (v) => find(DIVISOR_METHODS, v);
export const statutoryLabel = (v) => find(STATUTORY_TYPES, v);
export const penaltyTypeLabel = (v) => find(PENALTY_TYPES, v);

/** A penalty rule in words. */
export function penaltyRuleText(r) {
  const free = r.freeOccurrences ? `, first ${r.freeOccurrences} free each month` : '';
  if (r.method === 'NONE') return 'No deduction';
  if (r.method === 'PER_MINUTE') return `${r.value != null ? `₹${r.value}` : 'Own pay'} per minute${free}`;
  if (r.method === 'FIXED_PER_DAY') return `₹${r.value} per day${free}`;
  return `${r.method === 'HALF_DAY_AFTER_N' ? 'Half a day' : 'A full day'} for every ${r.afterN} times${free}`;
}

/* Stage 10C */
export const RUN_STATUS = {
  DRAFT: { label: 'Draft', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'info' },
  LOCKED: { label: 'Locked', tone: 'success' },
};
export const LINE_GROUPS = [
  { value: 'EARNING', label: 'Earnings' },
  { value: 'DEDUCTION', label: 'Deductions' },
  { value: 'EMPLOYER', label: 'Employer contributions (not deducted from pay)' },
];
export const monthLabel = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
};

/* Stage 10F */
export const PAYMENT = {
  PENDING: { label: 'Payment pending', tone: 'warning' },
  PAID: { label: 'Paid', tone: 'success' },
  ON_HOLD: { label: 'On hold', tone: 'danger' },
};

/* Stage 10G */
export const QUERY_TYPES = [
  { value: 'DEDUCTION', label: 'A deduction' },
  { value: 'WRONG_AMOUNT', label: 'A wrong amount' },
  { value: 'MISSING_ITEM', label: 'Something missing' },
  { value: 'OTHER', label: 'Something else' },
];
export const QUERY_STATUS = {
  OPEN: { label: 'Open', tone: 'warning' },
  IN_REVIEW: { label: 'Being looked at', tone: 'info' },
  RESOLVED: { label: 'Answered', tone: 'success' },
  REJECTED: { label: 'Closed', tone: 'neutral' },
};
export const SETTLEMENT_STATUS = {
  DRAFT: { label: 'Draft', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'info' },
  PAID: { label: 'Paid', tone: 'success' },
  CANCELLED: { label: 'Cancelled', tone: 'neutral' },
};
export const RECONCILE = {
  MATCHED: { label: 'Matched', tone: 'success' },
  UNPAID: { label: 'Not paid', tone: 'warning' },
  DIFFERENCE: { label: 'Difference', tone: 'danger' },
  ON_HOLD: { label: 'On hold', tone: 'neutral' },
};
