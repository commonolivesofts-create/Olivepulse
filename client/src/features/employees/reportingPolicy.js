/** What a daily-report override means in practice (DAY-002). */
export function effectiveText(override, companyDefault) {
  if (override === 'REQUIRED') return 'Daily reports required (set for this employee)';
  if (override === 'EXEMPT') return 'Daily reports not required (set for this employee)';
  return companyDefault ? 'Daily reports required (company default)' : 'Daily reports not required (company default)';
}
