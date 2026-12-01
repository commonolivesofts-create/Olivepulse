import { Navigate, useParams, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { OwnDailyReport, OwnSummaryReport } from './AttendanceReports.jsx';
import { OwnDeductionReport } from './DeductionReports.jsx';

const TABS = [
  { tab: 'summary', title: 'Monthly summary' },
  { tab: 'daily', title: 'Daily attendance' },
  { tab: 'deductions', title: 'Deductions', permission: 'payslips.view_own' },
];

/** ?year=2026&month=11 (month empty = all months) from a link such as the dashboard card; otherwise the defaults. */
function initialFilters(params) {
  const year = params.get('year');
  if (!/^\d{4}$/.test(year ?? '')) return undefined;
  const month = params.get('month') ?? '';
  return { year, month: /^([1-9]|1[0-2])$/.test(month) ? month : '' };
}

/** /hrms/my-reports/:tab — the signed-in person's own attendance reports (no entity or employee filter). */
export function MyReportsPage() {
  const { tab } = useParams();
  const [params] = useSearchParams();
  const { hasPermission } = useAuth();
  const tabs = TABS.filter((t) => !t.permission || hasPermission(t.permission));
  const current = tabs.find((t) => t.tab === tab);
  useDocumentTitle(current?.title ?? 'My attendance reports');
  if (!current) return <Navigate to="/hrms/my-reports/summary" replace />;
  const initial = initialFilters(params);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · My reports"
        title="My attendance reports"
        description="Your own attendance and deductions for a month or a whole year. Download as Excel or PDF, or print."
      />
      <Tabs
        label="My attendance reports"
        items={tabs.map((t) => ({ to: `/hrms/my-reports/${t.tab}`, label: t.title }))}
        className="mb-4"
      />
      {tab === 'summary' && <OwnSummaryReport />}
      {tab === 'daily' && <OwnDailyReport />}
      {tab === 'deductions' && <OwnDeductionReport key={params.toString()} initial={initial} />}
    </>
  );
}
