import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
  Building2,
  CalendarDays,
  CalendarRange,
  CalendarX,
  ClipboardCheck,
  Crown,
  Fingerprint,
  Gauge,
  Inbox,
  Landmark,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { KpiCard } from '../../components/ui/KpiCard.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { ProgressRing } from '../../components/ui/ProgressRing.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StackedBar } from '../../components/ui/StackedBar.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TrendBars } from '../../components/ui/TrendBars.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatDate, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { Pane } from './Board.jsx';
import { ComingUp, NeedsAttention } from './HrToday.jsx';
import { useHrToday } from './useHrToday.js';
import { ArrivalsPane, AwayPane, HealthPane } from './HrWidgets.jsx';
import { EmployeeMonthReport } from './EmployeeMonthReport.jsx';

/**
 * Attendance & HR command centre — the admin dashboard (redesign, 2026-12-01). Dense, one screen of what matters:
 *   1. a compact toolbar: greeting, live clock, entity and month (outside any clipped card, so menus open freely),
 *   2. six KPIs: headcount, at work today, month attendance rate, absent days, late arrivals, deductions / leave,
 *   3. today (ring + breakdown) beside the month's daily attendance trend,
 *   4. the attendance calendar beside the action centre (what waits for someone),
 *   5. departments, coming up and payroll,
 *   6. leaderboards: most absent, most late, highest deductions, perfect attendance.
 * Real data only (two existing requests and /hrms/dashboard/month, counted like the reports). Absent, late and
 * calendar days open the dates with the people.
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
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const days = (n) => (n == null ? '—' : Number.isInteger(n) ? String(n) : n.toFixed(1));
const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const isoWeekday = (date) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
const KINDS = {
  present: { title: 'Present', tone: 'success' },
  absent: { title: 'Absent', tone: 'danger' },
  leave: { title: 'On leave', tone: 'info' },
  review: { title: 'To review', tone: 'warning' },
  late: { title: 'Late', tone: 'warning' },
};
const BASIS = { FINAL: 'final', ESTIMATE: 'estimate', NO_SETUP: 'no payroll setup' };

function monthOptions() {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: `${MONTHS[d.getMonth()]} ${d.getFullYear()}` };
  });
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function HrCommandCenter({ actions }) {
  const { me, hasPermission } = useAuth();
  const now = useClock();
  const { context, entityId, setEntityId } = useActiveEntity();
  const hr = useHrToday(entityId);
  const d = hr.dashboard.data;
  const options = useMemo(() => monthOptions(), []);
  const [period, setPeriod] = useState(options[0].value);
  const [year, month] = period.split('-');
  const load = useCallback(
    (signal) =>
      entityId
        ? apiRequest(`/hrms/dashboard/month?entityId=${entityId}&year=${year}&month=${month}`, { signal })
        : Promise.resolve({ data: null }),
    [entityId, year, month],
  );
  const m = useApiData(load);
  const data = m.data;
  const [dialog, setDialog] = useState(null);
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="flex flex-col gap-3">
      {/* 1. Toolbar */}
      <header className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-caption font-medium text-ink-muted">
            <span className="live-dot" aria-hidden="true" />
            {dateFmt.format(now)} · <span className="font-mono tabular-nums">{timeFmt.format(now)}</span>
          </p>
          <h1 className="text-[22px] leading-tight font-bold tracking-tight text-ink">
            {greeting}, {me.employee.displayName.split(' ')[0]}
          </h1>
          <p className="text-small text-ink-muted">Attendance & HR command centre{d ? ` · ${d.entity.name}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
          <FilterSelect label="Month" value={period} onChange={setPeriod} options={options} />
          <LinkButton to="/hrms/attendance" icon={Fingerprint}>
            Attendance
          </LinkButton>
          {hr.canApprove && (
            <LinkButton to="/hrms/approvals" icon={Inbox} variant="primary">
              Approvals{hr.approvals.data?.length ? ` (${hr.approvals.data.length})` : ''}
            </LinkButton>
          )}
        </div>
      </header>

      {(m.error || hr.dashboard.error) && <Alert tone="error">{(m.error ?? hr.dashboard.error).message}</Alert>}
      {data?.noShiftDays > 0 && (
        <Alert tone="warning">
          {data.noShiftDays} day(s) this month have no shift, so weekly offs count as working days. Set up shifts to
          make the month exact.
        </Alert>
      )}

      {/* 2. KPIs */}
      {!d || !data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-[124px] rounded-2xl" />
          ))}
        </div>
      ) : (
        <Kpis d={d} data={data} onDates={(kind) => setDialog({ kind })} />
      )}

      {/* Employee attendance report (current month by default, any of the last 12) */}
      {data && <EmployeeMonthReport data={data} period={period} periodOptions={options} onPeriod={setPeriod} />}

      {/* 3. Today, health score, who is away */}
      {d && data && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
          <TodayPane d={d} />
          <HealthPane data={data} />
          <AwayPane
            data={data}
            onDay={(date, ids, holiday) =>
              setDialog({ people: ids, title: `${formatDate(date)}${holiday ? ` · ${holiday}` : ''} · on leave` })
            }
          />
        </div>
      )}

      {/* 4. Daily trend + arrival heatmap */}
      {data && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <TrendPane data={data} />
          </div>
          <ArrivalsPane arrivals={data.arrivals} />
        </div>
      )}

      {/* 4. Calendar + action centre */}
      {data && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <div className="min-w-0 xl:col-span-2">
            <Pane
              title="Attendance calendar"
              description={`${MONTHS[data.month - 1]} ${data.year} · share of working people present`}
              icon={CalendarDays}
            >
              <Calendar data={data} onDay={(date) => setDialog({ date })} />
            </Pane>
          </div>
          <NeedsAttention hr={hr} />
        </div>
      )}

      {/* 5. Departments, coming up, payroll */}
      {d && data && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
          <DepartmentsPane departments={data.departments} />
          <ComingUp hr={hr} />
          {hasPermission('payroll_runs.view') ? (
            <PayrollPane d={d} data={data} />
          ) : (
            <HeadcountPane data={data} onOpen={(ids, title) => setDialog({ people: ids, title })} />
          )}
        </div>
      )}

      {/* 6. Leaderboards */}
      {data && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-4">
          <TopList
            title="Most absent"
            icon={CalendarX}
            rows={data.topAbsent}
            employees={data.employees}
            format={(v) => `${days(v)} d`}
            empty="Nobody was absent."
          />
          <TopList
            title="Most late arrivals"
            icon={AlarmClock}
            rows={data.topLate}
            employees={data.employees}
            format={(v) => `${v}×`}
            empty="Nobody came in late."
          />
          {data.deductions ? (
            <TopList
              title="Highest deductions"
              icon={Wallet}
              rows={data.deductions.top}
              employees={data.employees}
              format={formatMoney}
              empty="No deductions this month."
            />
          ) : (
            <TopList
              title="Joined this month"
              icon={Users}
              rows={data.headcount.joiners.map((id) => ({ employeeId: id, value: null }))}
              employees={data.employees}
              format={() => 'New'}
              empty="Nobody joined this month."
            />
          )}
          <TopList
            title="Perfect attendance"
            icon={Crown}
            rows={data.perfect.slice(0, 5).map((id) => ({ employeeId: id, value: null }))}
            employees={data.employees}
            format={() => '100%'}
            empty="Nobody yet: no absence and no late arrival."
            more={data.perfect.length > 5 ? `${data.perfect.length} people in all` : null}
          />
        </div>
      )}

      {dialog && data && <PeopleDialog data={data} dialog={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

/* ---------------- KPIs ---------------- */

function Kpis({ d, data, onDates }) {
  const t = d.today;
  const atWork = t.present + t.halfDay + t.missingPunch + t.pendingReview;
  const rates = data.byDate.filter((x) => x.working > 0).map((x) => Math.round((x.present.length / x.working) * 100));
  const absentSeries = data.byDate.filter((x) => x.working > 0).map((x) => x.absent.length);
  const lateSeries = data.byDate.filter((x) => x.working > 0).map((x) => x.late.length);
  // Change vs last month, as rates (a month in progress is compared fairly with a whole one), in % points.
  const p = data.previous;
  const share = (part, whole) => (whole ? (part / whole) * 100 : null);
  const delta = (now, before, goodWhen) =>
    now == null || before == null
      ? undefined
      : { value: Math.round((now - before) * 10) / 10, unit: ' pts', goodWhen, label: 'vs last month' };
  const absentNow = share(data.totals.absent, data.totals.workingDays);
  const absentBefore = share(p.absent, p.workingDays);
  const lateNow = share(data.totals.lateDays, data.totals.present);
  const lateBefore = share(p.lateDays, p.present);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6">
      <KpiCard
        label="Headcount"
        value={d.people.active}
        icon={Users}
        to="/employees"
        hint={`+${data.headcount.joiners.length} joined · −${data.headcount.leavers.length} left this month`}
        delta={
          p.people ? { value: d.people.active - p.people, unit: '', goodWhen: 'up', label: 'vs last month' } : undefined
        }
      />
      <KpiCard
        label="At work today"
        value={atWork}
        suffix={` / ${d.people.active}`}
        icon={UserCheck}
        tone="success"
        to="/hrms/attendance"
        hint={`${t.late} late · ${t.onLeave} on leave · ${t.absent} absent`}
      />
      <KpiCard
        label="Attendance rate"
        value={data.attendanceRate}
        suffix="%"
        icon={Gauge}
        to="/hrms/summary-reports/attendance-summary"
        series={rates}
        hint={`${days(data.totals.present)} of ${days(data.totals.workingDays)} working days`}
        delta={delta(data.attendanceRate, p.attendanceRate, 'up')}
      />
      <KpiCard
        label="Absent days"
        value={data.totals.absent}
        format={days}
        icon={CalendarX}
        tone="danger"
        series={absentSeries}
        delta={delta(absentNow, absentBefore, 'down')}
      >
        <TextButton icon={CalendarDays} onClick={() => onDates('absent')}>
          View dates
        </TextButton>
      </KpiCard>
      <KpiCard
        label="Late arrivals"
        value={data.totals.lateDays}
        icon={AlarmClock}
        tone="warning"
        series={lateSeries}
        delta={delta(lateNow, lateBefore, 'down')}
      >
        <TextButton icon={CalendarDays} onClick={() => onDates('late')}>
          View dates
        </TextButton>
      </KpiCard>
      {data.deductions ? (
        <KpiCard
          label="Deductions"
          value={data.deductions.total}
          format={formatMoney}
          icon={Wallet}
          tone="warning"
          to="/hrms/summary-reports/attendance-deductions"
          hint={`Absence ${formatMoney(data.deductions.absence)} · time ${formatMoney(data.deductions.time)} · ${BASIS[data.deductions.basis]}`}
        />
      ) : (
        <KpiCard label="Leave days" value={data.totals.leave} format={days} icon={CalendarRange} tone="info">
          <TextButton icon={CalendarDays} onClick={() => onDates('leave')}>
            View dates
          </TextButton>
        </KpiCard>
      )}
    </div>
  );
}

/* ---------------- Today and trend ---------------- */

function TodayPane({ d }) {
  const t = d.today;
  const onTime = Math.max(0, t.present + t.halfDay - t.late);
  const notRecorded = Math.max(0, d.people.active - t.recorded);
  const atWork = t.present + t.halfDay + t.missingPunch + t.pendingReview;
  const share = d.people.active ? Math.round((atWork / d.people.active) * 100) : null;
  const rows = [
    { key: 'ontime', label: 'On time', value: onTime, tone: 'neutral' },
    { key: 'late', label: 'Late', value: t.late, tone: 'warning' },
    { key: 'review', label: 'To review', value: t.missingPunch + t.pendingReview, tone: 'info' },
    { key: 'leave', label: 'On leave', value: t.onLeave, tone: 'violet' },
    { key: 'absent', label: 'Absent', value: t.absent, tone: 'danger' },
  ];
  return (
    <Pane title="Today" description={formatDate(d.date)} icon={ClipboardCheck}>
      <div className="flex items-center gap-4">
        <ProgressRing value={share} label="at work" size={104} />
        <dl className="grid flex-1 grid-cols-2 gap-x-3 gap-y-1.5 text-small">
          {rows.map((r) => (
            <div key={r.key} className="flex items-center justify-between gap-2">
              <dt className="text-ink-muted">{r.label}</dt>
              <dd className="font-mono font-semibold text-ink tabular-nums">{r.value}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-2">
            <dt className="text-ink-muted">No punch yet</dt>
            <dd className="font-mono font-semibold text-ink tabular-nums">{notRecorded}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-3">
        <StackedBar items={rows.filter((r) => r.value > 0)} label="Today's attendance" />
      </div>
    </Pane>
  );
}

function TrendPane({ data }) {
  const items = data.byDate
    .filter((x) => x.date <= data.countedTo && x.working > 0)
    .map((x) => {
      const rate = Math.round((x.present.length / x.working) * 100);
      return { key: x.date, label: String(Number(x.date.slice(8, 10))), value: rate, display: `${rate}%` };
    });
  return (
    <Pane
      title="Daily attendance"
      description={`${MONTHS[data.month - 1]} ${data.year} · present as a share of working people`}
      icon={TrendingUp}
    >
      {items.length === 0 ? (
        <p className="text-small text-ink-muted">No working days counted yet this month.</p>
      ) : (
        <TrendBars label="Daily attendance rate" items={items} max={100} labelPrefix="Day" />
      )}
    </Pane>
  );
}

/* ---------------- Calendar ---------------- */

function Calendar({ data, onDay }) {
  const lastDay = Number(data.to.slice(8, 10));
  const byDate = new Map(data.byDate.map((x) => [x.date, x]));
  const cells = [
    ...Array.from({ length: isoWeekday(data.from) }, (_, i) => ({ blank: i })),
    ...Array.from({ length: lastDay }, (_, i) => {
      const date = `${data.from.slice(0, 8)}${String(i + 1).padStart(2, '0')}`;
      return { date, day: byDate.get(date) ?? null };
    }),
  ];
  const toneOf = (day, date) => {
    if (date > data.countedTo || !day) return 'border-dashed border-line text-ink-muted';
    if (day.working === 0) return 'border-line bg-surface-alt text-ink-muted';
    const rate = day.present.length / day.working;
    if (rate >= 0.9) return 'border-success-line bg-success-soft text-success-text';
    if (rate >= 0.7) return 'border-warning-line bg-warning-soft text-warning-text';
    return 'border-danger-line bg-danger-soft text-danger-text';
  };
  return (
    <>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-caption font-medium text-ink-muted">
            {w}
          </div>
        ))}
        {cells.map((c) =>
          c.blank !== undefined ? (
            <div key={`b${c.blank}`} aria-hidden="true" />
          ) : (
            <button
              key={c.date}
              type="button"
              disabled={!c.day || c.date > data.countedTo}
              onClick={() => onDay(c.date)}
              aria-label={
                c.day
                  ? `${formatDate(c.date)}: ${c.day.present.length} present, ${c.day.absent.length} absent of ${c.day.working} working`
                  : formatDate(c.date)
              }
              className={`flex h-11 flex-col items-center justify-center rounded-lg border text-small transition hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default ${toneOf(c.day, c.date)}`}
            >
              <span className="leading-none font-semibold tabular-nums">{Number(c.date.slice(8, 10))}</span>
              {c.day && c.day.working > 0 && c.date <= data.countedTo && (
                <span className="font-mono text-overline leading-tight tabular-nums">
                  {c.day.present.length}/{c.day.working}
                </span>
              )}
            </button>
          ),
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Badge tone="success">90%+ present</Badge>
        <Badge tone="warning">70–89%</Badge>
        <Badge tone="danger">below 70%</Badge>
        <Badge>Off day</Badge>
      </div>
    </>
  );
}

/* ---------------- Departments, payroll, headcount ---------------- */

function DepartmentsPane({ departments }) {
  return (
    <Pane title="By department" description="Attendance rate this month" icon={Building2}>
      {departments.length === 0 ? (
        <p className="text-small text-ink-muted">No people in this entity.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {departments.slice(0, 7).map((dep) => (
            <li key={dep.name} className="text-small">
              <div className="mb-1 flex items-baseline justify-between gap-2">
                <span className="truncate text-ink">
                  {dep.name} <span className="text-ink-muted">· {dep.people}</span>
                </span>
                <span className="font-mono font-semibold text-ink tabular-nums">
                  {dep.rate == null ? '—' : `${dep.rate}%`}
                </span>
              </div>
              <ProgressBar value={dep.rate} className="w-full" />
            </li>
          ))}
        </ul>
      )}
    </Pane>
  );
}

function PayrollPane({ d, data }) {
  const p = d.payroll;
  return (
    <Pane title="Payroll" icon={Landmark} description={p ? `Latest month ${p.periodMonth}` : 'No payroll month yet'}>
      <dl className="grid grid-cols-2 gap-2 text-small">
        {p && (
          <>
            <Stat
              label="Status"
              value={<Badge tone={p.status === 'LOCKED' ? 'success' : 'warning'}>{p.status}</Badge>}
            />
            <Stat label="People paid" value={p.people} />
            <Stat label="Gross" value={formatMoney(p.gross)} />
            <Stat label="Net pay" value={formatMoney(p.netPay)} />
          </>
        )}
        <Stat label="Absence deduction" value={formatMoney(data.deductions?.absence ?? 0)} />
        <Stat label="Time deduction" value={formatMoney(data.deductions?.time ?? 0)} />
      </dl>
      <div className="mt-3">
        <LinkButton to="/hrms/payroll/runs" icon={Landmark}>
          Open payroll
        </LinkButton>
      </div>
    </Pane>
  );
}

function HeadcountPane({ data, onOpen }) {
  return (
    <Pane title="Headcount" icon={Users} description={`${data.headcount.people} people this month`}>
      <dl className="grid grid-cols-2 gap-2 text-small">
        <Stat label="Joined" value={data.headcount.joiners.length} />
        <Stat label="Left" value={data.headcount.leavers.length} />
        <Stat label="Leave days" value={days(data.totals.leave)} />
        <Stat label="Days to review" value={days(data.totals.review)} />
      </dl>
      <div className="mt-3 flex gap-4">
        <TextButton icon={Users} onClick={() => onOpen(data.headcount.joiners, 'Joined this month')}>
          Joiners
        </TextButton>
        <TextButton icon={Users} onClick={() => onOpen(data.headcount.leavers, 'Left this month')}>
          Leavers
        </TextButton>
      </div>
    </Pane>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border border-line bg-surface/60 px-3 py-2">
      <dt className="text-caption text-ink-muted">{label}</dt>
      <dd className="font-mono font-semibold text-ink tabular-nums">{value}</dd>
    </div>
  );
}

/* ---------------- People ---------------- */

function PersonChip({ person }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2 py-0.5 text-small text-ink">
      <Avatar name={person.name} size="sm" />
      {person.name}
      <span className="font-mono text-overline text-ink-muted">{person.employeeCode}</span>
    </span>
  );
}

function PeopleDialog({ data, dialog, onClose }) {
  const name = (id) => data.employees[id] ?? { name: `#${id}`, employeeCode: '' };
  const chips = (ids) => (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id) => (
        <PersonChip key={id} person={name(id)} />
      ))}
    </div>
  );
  if (dialog.people) {
    return (
      <Dialog open drawer onClose={onClose} title={dialog.title} description={`${dialog.people.length} people`}>
        {dialog.people.length ? chips(dialog.people) : <p className="text-small text-ink-muted">Nobody.</p>}
      </Dialog>
    );
  }
  if (dialog.date) {
    const day = data.byDate.find((x) => x.date === dialog.date);
    return (
      <Dialog
        open
        drawer
        onClose={onClose}
        title={`${weekdayName.format(new Date(`${dialog.date}T00:00:00Z`))}, ${formatDate(dialog.date)}`}
        description={`${day.present.length} present · ${day.absent.length} absent · ${day.leave.length} on leave · ${day.working} working`}
      >
        <div className="flex flex-col gap-4">
          {Object.entries(KINDS).map(([kind, k]) =>
            day[kind].length ? (
              <div key={kind}>
                <p className="mb-1.5 flex items-center gap-2 text-small font-semibold text-ink">
                  <Badge tone={k.tone}>{k.title}</Badge> {day[kind].length}
                </p>
                {chips(day[kind])}
              </div>
            ) : null,
          )}
        </div>
      </Dialog>
    );
  }
  const k = KINDS[dialog.kind];
  const dates = data.byDate.filter((x) => x[dialog.kind].length > 0);
  return (
    <Dialog
      open
      drawer
      onClose={onClose}
      title={`${k.title} · ${MONTHS[data.month - 1]} ${data.year}`}
      description={`${dates.length} date(s) · ${data.entity.name}`}
    >
      {dates.length === 0 && <p className="text-small text-ink-muted">No dates this month.</p>}
      <ul className="flex flex-col divide-y divide-line">
        {dates.map((x) => (
          <li key={x.date} className="py-2">
            <p className="mb-1.5 flex items-center justify-between gap-2 text-small">
              <span className="font-semibold text-ink">
                {weekdayName.format(new Date(`${x.date}T00:00:00Z`))}, {formatDate(x.date)}
              </span>
              <Badge tone={k.tone}>
                {x[dialog.kind].length} of {x.working}
              </Badge>
            </p>
            {chips(x[dialog.kind])}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function TopList({ title, icon, rows, employees, format, empty, more = null }) {
  return (
    <Pane title={title} icon={icon} actions={more && <span className="text-caption text-ink-muted">{more}</span>}>
      {rows.length === 0 ? (
        <p className="text-small text-ink-muted">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {rows.map((r, i) => {
            const person = employees[r.employeeId] ?? { name: `#${r.employeeId}`, employeeCode: '' };
            return (
              <li key={r.employeeId} className="flex items-center gap-2 text-small">
                <span className="w-4 font-mono text-overline text-ink-muted tabular-nums">{i + 1}</span>
                <Avatar name={person.name} size="sm" />
                <span className="min-w-0 flex-1 truncate text-ink">
                  {person.name} <span className="font-mono text-overline text-ink-muted">{person.employeeCode}</span>
                </span>
                <span className="font-mono font-semibold text-ink tabular-nums">{format(r.value)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </Pane>
  );
}
