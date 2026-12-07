import { AlarmClock, ArrowRight, CalendarDays, Check, Plane, X } from '../../../components/ui/symbols.jsx';
import { Link } from 'react-router';
import { AreaChart } from '../../../components/ui/AreaChart.jsx';
import { Avatar } from '../../../components/ui/Avatar.jsx';
import { Badge } from '../../../components/ui/Badge.jsx';
import { DonutChart } from '../../../components/ui/DonutChart.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { Panel } from '../../../components/ui/Panel.jsx';
import { ProgressBar } from '../../../components/ui/ProgressBar.jsx';
import { FilterSelect } from '../../../components/ui/SelectField.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { dailyRates, leaveForPanel, presenceParts, shareText } from './overviewData.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmt = (iso) => shortDate.format(new Date(`${iso}T00:00:00Z`));

/** "View all" link in a card header. */
export function ViewAll({ to, label = 'View all' }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 rounded-md text-caption font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      {label}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

/** Skeleton rows while a card loads. */
export function CardSkeleton({ rows = 3 }) {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-2.5 w-1/3" />
          </div>
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

const TILES = [
  { key: 'present', label: 'Present', icon: Check, tile: 'tile-success', ink: 'text-success-text' },
  { key: 'late', label: 'Late', icon: AlarmClock, tile: 'tile-warning', ink: 'text-warning-text' },
  { key: 'leave', label: 'On leave', icon: Plane, tile: 'tile-info', ink: 'text-primary' },
  { key: 'absent', label: 'Absent', icon: X, tile: 'tile-danger', ink: 'text-danger-text' },
];

/** Attendance summary (today): four pastel tiles — present, late, on leave, absent — with their share of headcount. */
export function AttendanceSummary({ hr, loading, dayLink }) {
  const values = hr && {
    present: hr.today.present + hr.today.halfDay,
    late: hr.today.late,
    leave: hr.today.onLeave,
    absent: hr.today.absent,
  };
  return (
    <Panel title="Attendance summary" description="Today" actions={hr && <ViewAll to={dayLink} label="Day view" />}>
      {!hr ? (
        loading ? (
          <div className="grid grid-cols-2 gap-2.5">
            {TILES.map((t) => (
              <Skeleton key={t.key} className="h-[74px] rounded-xl" />
            ))}
          </div>
        ) : (
          <EmptyState icon={CalendarDays} title="No attendance yet" />
        )
      ) : (
        <ul className="grid grid-cols-2 gap-2.5">
          {TILES.map(({ key, label, icon: Icon, tile, ink }) => (
            <li
              key={key}
              className={`${tile} grid grid-cols-[auto_1fr] items-center gap-x-2.5 rounded-xl border border-glass-line px-3 py-2.5`}
            >
              <span
                aria-hidden="true"
                className={`row-span-2 flex size-[30px] items-center justify-center rounded-full bg-surface shadow-[0_2px_6px_var(--color-glass-shadow)] ${ink}`}
              >
                <Icon className="size-4" />
              </span>
              <span className="text-[19px] leading-none font-extrabold text-ink tabular-nums">{values[key]}</span>
              <span className="text-caption font-medium text-ink-muted">{label}</span>
              <span className={`col-span-2 justify-self-end text-caption font-bold tabular-nums ${ink}`}>
                {shareText(values[key], hr.people.active)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Employee presence: a donut of today's attendance (disjoint parts) with the headcount in the centre. */
export function PresenceDonut({ hr, loading }) {
  if (!hr) {
    return (
      <Panel title="Employee presence">
        {loading ? (
          <Skeleton className="h-[118px] w-full rounded-xl" />
        ) : (
          <EmptyState icon={CalendarDays} title="No data" />
        )}
      </Panel>
    );
  }
  const p = presenceParts(hr);
  const segments = [
    { key: 'onTime', label: 'On time', value: p.onTime, color: 'var(--color-chart-success)' },
    { key: 'late', label: 'Late', value: p.late, color: 'var(--color-chart-warning)' },
    { key: 'leave', label: 'On leave', value: p.leave, color: 'var(--color-chart-leave)' },
    { key: 'absent', label: 'Absent', value: p.absent, color: 'var(--color-chart-danger)' },
    ...(p.review > 0 ? [{ key: 'review', label: 'To review', value: p.review, color: 'var(--color-chart-info)' }] : []),
    ...(p.notRecorded > 0
      ? [{ key: 'none', label: 'Not recorded', value: p.notRecorded, color: 'var(--color-line-strong)' }]
      : []),
  ];
  return (
    <Panel title="Employee presence">
      <DonutChart segments={segments} centerLabel="Employees" total={hr.people.active} />
    </Panel>
  );
}

/**
 * Attendance rate per day of the chosen month (present ÷ people with a working day), with month and year menus.
 * The backend counts attendance per month and per date, so this is the daily rate of one month; the header shows the
 * month's rate and last month's for comparison.
 */
export function AttendanceRateChart({ month, setMonth, overview, loading, today, years }) {
  const rates = overview ? dailyRates(overview.byDate, today) : [];
  const points = rates.map((r, i) => ({
    label: fmt(r.date),
    axisLabel:
      i === 0 || i === rates.length - 1 || Number(r.date.slice(8)) % 5 === 0 ? String(Number(r.date.slice(8))) : '',
    value: r.rate,
    detail: r.working ? `${r.present} of ${r.working} present` : 'No working day',
  }));
  const rate = overview?.attendanceRate ?? null;
  const prev = overview?.previous?.attendanceRate ?? null;
  return (
    <Panel
      title="Attendance rate"
      description={
        rate === null ? 'Per working day' : `${rate}% this month${prev === null ? '' : ` · ${prev}% last month`}`
      }
      actions={
        <div className="flex gap-1.5">
          <FilterSelect
            label="Month"
            value={String(month.month)}
            onChange={(v) => setMonth({ ...month, month: Number(v) })}
            options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
          />
          <FilterSelect
            label="Year"
            value={String(month.year)}
            onChange={(v) => setMonth({ ...month, year: Number(v) })}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
          />
        </div>
      }
    >
      {loading && !overview ? (
        <Skeleton className="h-[160px] w-full rounded-xl" />
      ) : points.some((p) => p.value !== null) ? (
        <AreaChart
          points={points}
          summary={`Daily attendance rate, ${MONTHS[month.month - 1]} ${month.year}: ${rate ?? 'no'}% for the month.`}
        />
      ) : (
        <EmptyState icon={CalendarDays} title="No working days counted yet">
          Rates appear once attendance is calculated for this month.
        </EmptyState>
      )}
    </Panel>
  );
}

const LEAVE_TONE = { PENDING: 'warning', APPROVED: 'success', REJECTED: 'danger', CANCELLED: 'neutral' };
const LEAVE_LABEL = { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected', CANCELLED: 'Cancelled' };

/** Leave requests: pending first, then upcoming approved leave — person, type, dates, days and status. */
export function LeaveRequests({ rows, loading, today, link }) {
  const list = rows ? leaveForPanel(rows, today) : [];
  return (
    <Panel title="Leave requests" actions={<ViewAll to={link} />}>
      {loading && !rows ? (
        <CardSkeleton rows={3} />
      ) : list.length === 0 ? (
        <EmptyState icon={Plane} title="No open leave requests">
          Pending and upcoming leave of your team shows here.
        </EmptyState>
      ) : (
        <ul className="flex flex-col">
          {list.map((r) => {
            const days = Number(r.units);
            return (
              <li
                key={r.id}
                className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-line/70 py-2.5 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
              >
                <Avatar name={r.employee.displayName ?? '?'} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-small font-semibold text-ink">{r.employee.displayName}</p>
                  <p className="truncate text-caption text-ink-muted">{r.leaveType?.name ?? 'Leave'}</p>
                </div>
                <div className="hidden items-center gap-1.5 text-caption text-ink-muted sm:flex">
                  <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="tabular-nums">
                    {fmt(r.fromDate)}
                    {r.toDate !== r.fromDate && ` – ${fmt(r.toDate)}`}
                    <span className="block">
                      {days} day{days === 1 ? '' : 's'}
                    </span>
                  </span>
                </div>
                <Badge tone={LEAVE_TONE[r.status]}>{LEAVE_LABEL[r.status] ?? r.status}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Attendance rate per department for the chosen month (the month overview's counting), lowest first. */
export function DepartmentRates({ overview, loading, monthName }) {
  const rows = [...(overview?.departments ?? [])].sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
  return (
    <Panel title="By department" description={`Attendance rate · ${monthName}`}>
      {loading && !overview ? (
        <CardSkeleton rows={4} />
      ) : rows.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No departments yet" />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.slice(0, 6).map((d) => (
            <li key={d.name}>
              <span className="flex items-center justify-between gap-3 text-small">
                <span className="min-w-0 truncate font-semibold text-ink">{d.name}</span>
                <span className="font-bold text-ink tabular-nums">{d.rate === null ? '—' : `${d.rate}%`}</span>
              </span>
              <ProgressBar value={d.rate} className="mt-1.5 w-full" />
              <span className="mt-1 block text-caption text-ink-muted tabular-nums">
                {d.people} people · {d.absent} absent day{d.absent === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
