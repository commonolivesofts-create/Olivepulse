import { Link } from 'react-router';
import {
  AlarmClock,
  ArrowRight,
  CalendarHeart,
  Check,
  CircleDashed,
  Clock,
  FileQuestion,
  Fingerprint,
  Inbox,
  Plane,
  SunMedium,
  Wallet,
  X,
} from '../../components/ui/symbols.jsx';
import { AreaChart } from '../../components/ui/AreaChart.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { formatMoney } from '../../utils/format.js';
import { ViewAll } from '../home/overview/AttendanceWidgets.jsx';

const shortDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayParts = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const at = (iso) => new Date(`${iso}T00:00:00Z`);

/** Today's eight attendance states as pastel tiles; each links to where it can be checked. */
const STATES = [
  { key: 'present', label: 'Present', icon: Check, tile: 'tile-success', ink: 'text-success-text' },
  { key: 'halfDay', label: 'Half day', icon: SunMedium, tile: 'tile-info', ink: 'text-primary' },
  { key: 'absent', label: 'Absent', icon: X, tile: 'tile-danger', ink: 'text-danger-text' },
  { key: 'onLeave', label: 'On leave', icon: Plane, tile: 'tile-info', ink: 'text-primary' },
  { key: 'late', label: 'Late', icon: AlarmClock, tile: 'tile-warning', ink: 'text-warning-text' },
  { key: 'missingPunch', label: 'Missing punch', icon: Fingerprint, tile: 'tile-warning', ink: 'text-warning-text' },
  { key: 'pendingReview', label: 'To review', icon: FileQuestion, tile: 'tile-warning', ink: 'text-warning-text' },
  { key: 'notCalculated', label: 'Not calculated', icon: CircleDashed, tile: '', ink: 'text-ink-muted' },
];

/**
 * The HRMS home's live part (Stage 14A row 170, Stage 19 redesign): today's attendance as tiles beside the last
 * 14 days' trend, what waits for approval, the coming holidays and, for payroll users, the latest payroll month.
 * `d` is the /hrms/dashboard answer (loaded by the page, which also fills the banner from it).
 * @param {{ d: object, entityId: string }} props
 */
export function EntityDashboard({ d, entityId }) {
  const values = { ...d.today, notCalculated: Math.max(0, d.people.active - d.today.recorded) };
  const dayLink = `/hrms/attendance/day?entityId=${entityId}&date=${d.date}`;
  const trend = d.trend.map((t, i) => {
    const attended = t.present + t.halfDay;
    const counted = attended + t.absent + t.onLeave;
    return {
      label: shortDate.format(at(t.date)),
      axisLabel: i % 3 === 0 || i === d.trend.length - 1 ? shortDate.format(at(t.date)) : '',
      value: counted ? Math.round((attended / counted) * 100) : null,
      detail: counted ? `${attended} in · ${t.absent} absent · ${t.onLeave} on leave` : undefined,
    };
  });

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel
          title="Today"
          description={`${dayParts.format(at(d.date))} · ${d.people.active} active people · days count once calculated`}
          actions={<ViewAll to={dayLink} label="Day view" />}
        >
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {STATES.map(({ key, label, icon: Icon, tile, ink }) => (
              <li
                key={key}
                className={`${tile || 'bg-surface-alt'} flex flex-col gap-2 rounded-xl border border-glass-line px-3 py-2.5`}
              >
                <span
                  aria-hidden="true"
                  className={`flex size-[28px] items-center justify-center rounded-full bg-surface shadow-[0_2px_6px_var(--color-glass-shadow)] ${ink}`}
                >
                  <Icon className="size-3.5" />
                </span>
                <span>
                  <span className="block text-[20px] leading-none font-extrabold text-ink tabular-nums">
                    {values[key]}
                  </span>
                  <span className="mt-1 block text-caption font-medium text-ink-muted">{label}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Last 14 days" description="Share of people at work among those counted each day">
          {trend.some((t) => t.value !== null) ? (
            <AreaChart points={trend} summary="Attendance rate over the last 14 days." />
          ) : (
            <EmptyState icon={Clock} title="No days calculated yet">
              The trend appears once attendance is calculated.
            </EmptyState>
          )}
        </Panel>
      </div>

      <div className={`grid gap-4 md:grid-cols-2 ${d.payroll ? 'xl:grid-cols-3' : ''}`}>
        <Panel title="Waiting for approval" description="Requests of your people">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { label: 'HR requests', value: d.waiting.requests, to: '/hrms/request-register', icon: Inbox },
              { label: 'Leave requests', value: d.waiting.leave, to: '/hrms/leave/approvals', icon: Plane },
            ].map((w) => (
              <Link
                key={w.label}
                to={w.to}
                className={`lift group flex flex-col gap-2 rounded-xl border border-glass-line px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-primary ${
                  w.value > 0 ? 'tile-warning' : 'bg-surface-alt'
                }`}
              >
                <span className="flex items-center justify-between">
                  <span
                    aria-hidden="true"
                    className="flex size-[28px] items-center justify-center rounded-full bg-surface text-warning-text shadow-[0_2px_6px_var(--color-glass-shadow)]"
                  >
                    <w.icon className="size-3.5" />
                  </span>
                  <ArrowRight
                    className="size-4 text-ink-muted transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
                <span className="text-[22px] leading-none font-extrabold text-ink tabular-nums">{w.value}</span>
                <span className="text-caption font-medium text-ink-muted">{w.label}</span>
              </Link>
            ))}
          </div>
        </Panel>

        <Panel title="Holidays" description="Next 30 days" actions={<ViewAll to="/hrms/holidays" />}>
          {d.holidays.length === 0 ? (
            <EmptyState icon={CalendarHeart} title="No holidays in the next 30 days" />
          ) : (
            <ul className="flex flex-col gap-2">
              {d.holidays.map((h) => (
                <li key={h.date} className="flex items-center gap-3">
                  <span className="flex w-11 shrink-0 flex-col items-center rounded-xl border border-glass-line bg-primary-soft py-1 text-primary">
                    <span className="text-overline font-semibold uppercase">
                      {at(h.date).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })}
                    </span>
                    <span className="text-[17px] leading-none font-extrabold tabular-nums">
                      {at(h.date).getUTCDate()}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-small font-semibold text-ink">{h.name}</span>
                    <span className="block text-caption text-ink-muted">
                      {at(h.date).toLocaleDateString(undefined, { weekday: 'long', timeZone: 'UTC' })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {d.payroll && (
          <Panel
            title="Latest payroll"
            description={d.payroll.periodMonth}
            actions={<ViewAll to={`/hrms/payroll/runs/${d.payroll.runId}`} label="Open" />}
            className="md:col-span-2 xl:col-span-1"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-[40px] items-center justify-center rounded-2xl bg-primary-soft text-primary"
              >
                <Wallet className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[22px] leading-tight font-extrabold text-ink tabular-nums">
                  {formatMoney(d.payroll.netPay)}
                </p>
                <p className="text-caption text-ink-muted">Net pay · {d.payroll.people} people</p>
              </div>
              <span className="ml-auto">
                <Badge tone={d.payroll.status === 'LOCKED' || d.payroll.status === 'PAID' ? 'success' : 'warning'}>
                  {d.payroll.status.charAt(0) + d.payroll.status.slice(1).toLowerCase()}
                </Badge>
              </span>
            </div>
            <p className="mt-3 flex justify-between border-t border-line/70 pt-2.5 text-small text-ink-muted tabular-nums">
              <span>Gross</span>
              <span className="font-semibold text-ink">{formatMoney(d.payroll.gross)}</span>
            </p>
          </Panel>
        )}
      </div>
    </>
  );
}
