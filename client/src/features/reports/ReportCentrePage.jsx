import {
  CalendarCheck,
  ClipboardList,
  FileSpreadsheet,
  Fingerprint,
  HandCoins,
  Plane,
  Users,
} from '../../components/ui/symbols.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { ReportAnalytics } from './ReportAnalytics.jsx';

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

/**
 * /hrms/reports — the report centre. Stage 21E (mockup "Reports"): analytics on top for people who look after
 * attendance (ReportAnalytics.jsx), then the **export centre**: every report this person may open as a row with
 * what it shows, the formats it downloads in and Open.
 */
export function ReportCentrePage() {
  useDocumentTitle('HRMS reports');
  const { hasPermission } = useAuth();
  const canAnalytics = hasPermission('attendance.view_team');
  const { context, entityId, setEntityId } = useActiveEntity(canAnalytics);
  const groups = GROUPS.map((g) => ({
    ...g,
    reports: g.reports.filter((r) => r.any.some((p) => hasPermission(p))),
  })).filter((g) => g.reports.length > 0);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Reports"
        title="Reports"
        description="Trends for your people, and every report you may open. Downloads respect the same access."
        actions={
          canAnalytics &&
          context?.entities?.length > 1 && (
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
          )
        }
      />
      <div className="flex flex-col gap-4">
        {canAnalytics && entityId && <ReportAnalytics key={entityId} entityId={entityId} />}
        {groups.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title="No reports for you">
            Reports appear here when you are given access to them.
          </EmptyState>
        ) : (
          <Panel
            className="op-up"
            title="Export centre"
            description="Open a report to choose its filters and download it."
          >
            <div className="flex flex-col gap-5">
              {groups.map((g) => (
                <section key={g.title} aria-label={g.title}>
                  <h3 className="mb-1 font-mono text-[10.5px] font-medium tracking-[0.1em] text-ink-faint uppercase">
                    {g.title}
                  </h3>
                  <ul className="divide-y divide-line">
                    {g.reports.map((r, i) => (
                      <li
                        key={r.title}
                        className="op-up flex flex-wrap items-center gap-3 py-3"
                        style={{ animationDelay: `${i * 40}ms` }}
                      >
                        <span className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] bg-surface-alt text-primary">
                          <g.icon size={18} />
                        </span>
                        <div className="min-w-0 flex-1 basis-60">
                          <p className="text-[13.5px] font-semibold text-ink">{r.title}</p>
                          <p className="text-[12px] text-ink-muted">{r.text}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {r.formats.map((f) => (
                            <span
                              key={f}
                              className="rounded-[6px] border border-line-strong px-1.5 py-0.5 font-mono text-[10.5px] text-ink-muted"
                            >
                              {f === 'Excel' ? 'XLSX' : f}
                            </span>
                          ))}
                        </div>
                        <LinkButton to={r.to} variant="secondary" icon="arrow_forward" aria-label={`Open ${r.title}`}>
                          Open
                        </LinkButton>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
