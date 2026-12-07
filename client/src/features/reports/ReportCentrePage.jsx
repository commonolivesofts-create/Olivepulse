import { Link } from 'react-router';
import {
  CalendarCheck,
  ClipboardList,
  FileSpreadsheet,
  Fingerprint,
  HandCoins,
  Plane,
  Users,
} from '../../components/ui/symbols.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';

/**
 * Every HRMS report in one place (Stage 14C, rows 170–182): grouped, with what it shows, the formats it downloads
 * in, and a link. Only the reports the user may open are listed — the server checks the same permissions again.
 */
const GROUPS = [
  {
    title: 'People and organisation',
    icon: Users,
    reports: [
      {
        title: 'Group overview',
        to: '/hrms/group',
        any: ['group_overview.view'],
        text: 'Headcount, present and on leave per entity; payroll totals for payroll users.',
        formats: [],
      },
      {
        title: 'People report',
        to: '/hrms/people-report',
        any: ['employee_hr.view'],
        text: 'Everyone with designation, department, location, type, grade and joining date.',
        formats: ['Excel'],
      },
      {
        title: 'Expiring documents',
        to: '/hrms/expiring-documents',
        any: ['employee_documents.view'],
        text: 'Documents that have expired or expire soon.',
        formats: [],
      },
    ],
  },
  {
    title: 'Attendance',
    icon: CalendarCheck,
    reports: [
      {
        title: 'Attendance summary',
        to: '/hrms/summary-reports/attendance-summary',
        any: ['attendance_reports.view'],
        text: 'One entity, a month or the whole year: working, present and absent days per person and month, with subtotals.',
        formats: ['Excel', 'PDF'],
      },
      {
        title: 'Detailed daily attendance',
        to: '/hrms/summary-reports/daily-attendance',
        any: ['attendance_reports.view'],
        text: 'Every day per person: status, punch in and out, hours and missed minutes, with totals.',
        formats: ['Excel', 'PDF'],
      },
      {
        title: 'My attendance reports',
        to: '/hrms/my-reports',
        any: ['attendance.view_own'],
        text: 'Your own monthly summary, daily attendance and deductions.',
        formats: ['Excel', 'PDF'],
      },
      {
        title: 'Attendance deductions',
        to: '/hrms/summary-reports/attendance-deductions',
        any: ['payroll_runs.view'],
        text: 'One entity: absent days, missed minutes, absence and time deductions per person and month, with how each was worked out.',
        formats: ['Excel', 'PDF'],
      },
      {
        title: 'Daily attendance and exceptions',
        to: '/hrms/attendance/reports',
        any: ['attendance_reports.view'],
        text: 'Each day with IN / OUT, shift, hours and status; late, early, short and missing punches.',
        formats: ['Excel'],
      },
      {
        title: 'Manual corrections and imports',
        to: '/hrms/attendance/reports',
        any: ['attendance_reports.view'],
        text: 'Who changed attendance, when, why, before and after (choose “Manual corrections”).',
        formats: ['Excel'],
      },
      {
        title: 'Week-off and holiday work',
        to: '/hrms/summary-reports/off-day-work',
        any: ['attendance_reports.view'],
        text: 'Days worked on a weekly off or holiday, with the approved overtime beside them.',
        formats: ['Excel'],
      },
    ],
  },
  {
    title: 'Leave',
    icon: Plane,
    reports: [
      {
        title: 'Leave balances and register',
        to: '/hrms/leave/reports',
        any: ['leave_balances.view_team', 'leave_requests.view_team', 'leave_requests.approve_all'],
        text: 'Opening, credited, used, pending and remaining leave; every leave request of a period.',
        formats: ['Excel'],
      },
    ],
  },
  {
    title: 'Requests',
    icon: ClipboardList,
    reports: [
      {
        title: 'Request register and overtime',
        to: '/hrms/request-register',
        any: ['hr_requests.view_all'],
        text: 'Every HR request with its status and history; approved overtime per person and month.',
        formats: [],
      },
    ],
  },
  {
    title: 'Payroll',
    icon: HandCoins,
    reports: [
      {
        title: 'Payroll register',
        to: '/hrms/payroll/runs',
        any: ['payroll_runs.view'],
        text: 'Open a payroll month: every earning, deduction and contribution per person.',
        formats: ['Excel'],
      },
      {
        title: 'Deduction report',
        to: '/hrms/summary-reports/deductions',
        any: ['payroll_runs.view'],
        text: 'Deductions by type and month from approved and locked payroll, with their source.',
        formats: ['Excel', 'PDF'],
      },
      {
        title: 'Statutory contributions',
        to: '/hrms/summary-reports/statutory',
        any: ['payroll_runs.view'],
        text: 'Employee and employer shares per statutory rule and month.',
        formats: ['Excel', 'PDF'],
      },
    ],
  },
  {
    title: 'Biometric',
    icon: Fingerprint,
    reports: [
      {
        title: 'Sync, recovery and failed events',
        to: '/hrms/biometric/health',
        any: ['biometric.view'],
        text: 'Collectors, devices, batches, duplicates, unmapped scans and recovery per device.',
        formats: ['Excel'],
      },
    ],
  },
];

/** /hrms/reports — the report centre. */
export function ReportCentrePage() {
  useDocumentTitle('HRMS reports');
  const { hasPermission } = useAuth();
  const groups = GROUPS.map((g) => ({
    ...g,
    reports: g.reports.filter((r) => r.any.some((p) => hasPermission(p))),
  })).filter((g) => g.reports.length > 0);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Reports"
        title="Reports"
        description="Every HRMS report you may open, in one place. Each opens with its own filters; downloads respect the same access."
      />
      {groups.length === 0 ? (
        <EmptyState icon={FileSpreadsheet} title="No reports for you">
          Reports appear here when you are given access to them.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {groups.map((g) => (
            <Panel key={g.title} title={g.title} icon={g.icon} bodyClassName="">
              <ul className="divide-y divide-line">
                {g.reports.map((r) => (
                  <li key={r.title} className="flex flex-col gap-1 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to={r.to} className="font-medium text-primary hover:underline">
                        {r.title}
                      </Link>
                      {r.formats.map((f) => (
                        <Badge key={f}>{f}</Badge>
                      ))}
                    </div>
                    <p className="text-small text-ink-muted">{r.text}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
