import { useCallback, useState } from 'react';
import { ArrowRight, Wallet } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatMoney } from '../../utils/format.js';
import { Pane } from './Board.jsx';

/**
 * Deduction KPI card on the employee dashboard (enhancement stage 2). It reads the same endpoint as My reports →
 * Deductions, so its figures always match the report. Default = this month; Month / Year can be changed here.
 */

const MONTHS = [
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
];
const now = new Date();
const YEARS = Array.from({ length: 6 }, (_, i) => String(now.getFullYear() - i));

export function DeductionCard() {
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const query = new URLSearchParams({ year, month }).toString();
  const load = useCallback((signal) => apiRequest(`/me/deduction-reports?${query}`, { signal }), [query]);
  const { data, error, loading } = useApiData(load);
  const total = data?.total;
  const figures = [
    { label: 'Missed minutes', value: total ? String(total.missedMinutes) : '—' },
    { label: 'Absent days', value: total ? String(total.absentDays) : '—' },
    { label: 'Period', value: `${MONTHS[Number(month) - 1]} ${year}` },
  ];
  return (
    <Pane
      title="Deductions"
      description="Absence and time deductions"
      icon={Wallet}
      actions={
        <div className="flex gap-2">
          <FilterSelect
            label="Month"
            value={month}
            onChange={setMonth}
            options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
          />
          <FilterSelect
            label="Year"
            value={year}
            onChange={setYear}
            options={YEARS.map((y) => ({ value: y, label: y }))}
          />
        </div>
      }
    >
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && (
        <>
          <p className="flex items-center gap-2">
            <span className="font-mono text-kpi font-semibold text-ink tabular-nums">
              {formatMoney(total.totalDeduction)}
            </span>
            {data.hasEstimates && <Badge tone="warning">Estimate</Badge>}
          </p>
          <p className="mb-3 text-small text-ink-muted">Total deduction</p>
          <dl className="mb-3 grid grid-cols-3 gap-2">
            {figures.map((f) => (
              <div key={f.label}>
                <dt className="text-caption text-ink-muted">{f.label}</dt>
                <dd className="font-mono text-small font-medium text-ink tabular-nums">{f.value}</dd>
              </div>
            ))}
          </dl>
          <LinkButton to={`/hrms/my-reports/deductions?${query}`} icon={ArrowRight}>
            View details
          </LinkButton>
        </>
      )}
    </Pane>
  );
}
