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
