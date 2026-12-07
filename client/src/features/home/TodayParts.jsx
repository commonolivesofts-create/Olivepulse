import {
  CalendarCog,
  CircleCheck,
  Clock3,
  Flame,
  NotebookPen,
  TimerOff,
  TriangleAlert,
} from '../../components/ui/symbols.jsx';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { DayStateBadge } from '../dailyReports/DailyReportParts.jsx';
import { dayOffLabel, dayStateLabel } from '../dailyReports/dailyReportLabels.js';

const dayLetter = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const RHYTHM = 10;

/** Colour of a day in the rhythm strip. */
const TILE = {
  SUBMITTED: 'op-tile-good',
  SUBMITTED_LATE: 'op-tile-watch',
  MISSING: 'op-tile-bad',
  EXCUSED: 'op-tile-excused',
  DUE: 'op-tile-due',
};

function Shell({ children }) {
  return <div className="op-today-cell relative flex min-w-0 flex-col justify-center p-5 sm:p-6">{children}</div>;
}

/**
 * Today's daily update (DSH-03): a status mark (beating while it is still due, a check once submitted), the
 * state and when, the button to write or open it, and missing/late in the last 30 days.
 */
export function TodayUpdate({ days }) {
  const { hasPermission } = useAuth();
  const { data, error, loading } = days;

  if (loading && !data) {
    return (
      <Shell>
        <div role="status" aria-label="Loading…" className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-2xl" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <Skeleton className="mt-4 h-10 w-full rounded-full" />
      </Shell>
    );
  }
  if (error) {
    return (
      <Shell>
        <Alert tone="error">Could not load your daily updates.</Alert>
      </Shell>
    );
  }
  if (!data.setup) {
    return (
      <Shell>
        {hasPermission('work_calendar.configure') ? (
          <Alert tone="warning" title="Daily reporting is not set up">
            <span className="flex flex-wrap items-center gap-3">
              Set the company time zone and working days to start.
              <LinkButton to="/admin/work-calendar" icon={CalendarCog}>
                Set up the work calendar
              </LinkButton>
            </span>
          </Alert>
        ) : (
          <p className="text-ink-muted">Daily reporting has not been set up yet.</p>
        )}
      </Shell>
    );
  }

  const today = data.days.find((d) => d.date === data.today);
  const submitted = today?.report?.status === 'SUBMITTED';
  let note = dayOffLabel(today) ?? (today?.report ? 'Draft saved — not submitted yet' : 'Not started yet');
  if (submitted) note = `Submitted ${formatDateTime(today.report.submittedAt)}`;
  const MarkIcon = submitted ? CircleCheck : Clock3;

  return (
    <Shell>
      <div className="flex items-center gap-4">
        <span
          className={`op-mark relative flex size-14 shrink-0 items-center justify-center rounded-2xl ${submitted ? 'op-mark-done' : 'op-mark-due'}`}
        >
          <MarkIcon className="relative size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[16px] font-semibold text-ink">
            Today&apos;s update
            {today && <DayStateBadge state={today.state} />}
          </h2>
          <p className="mt-0.5 text-small text-ink-muted">{note}</p>
        </div>
      </div>

      <LinkButton
        to="/daily-updates/today"
        variant={submitted ? 'secondary' : 'primary'}
        icon={NotebookPen}
        className="mt-4 w-full"
      >
        {submitted ? 'Open today' : today?.report ? 'Continue your report' : 'Write today’s report'}
      </LinkButton>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link
          to="/daily-updates/history"
          className="flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 py-2 text-caption transition-colors hover:border-danger/40 focus-visible:outline-2 focus-visible:outline-primary"
        >
          <TimerOff
            className={`size-4 ${data.summary.missing ? 'text-danger-text' : 'text-ink-muted'}`}
            aria-hidden="true"
          />
          <span
            className={`font-mono text-small font-semibold ${data.summary.missing ? 'text-danger-text' : 'text-ink'}`}
          >
            {data.summary.missing}
          </span>
          <span className="text-ink-muted">missing · 30 days</span>
        </Link>
        <Link
          to="/daily-updates/history"
          className="flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 py-2 text-caption transition-colors hover:border-warning/40 focus-visible:outline-2 focus-visible:outline-primary"
        >
          <TriangleAlert
            className={`size-4 ${data.summary.late ? 'text-warning-text' : 'text-ink-muted'}`}
            aria-hidden="true"
          />
          <span
            className={`font-mono text-small font-semibold ${data.summary.late ? 'text-warning-text' : 'text-ink'}`}
          >
            {data.summary.late}
          </span>
          <span className="text-ink-muted">late · 30 days</span>
        </Link>
      </div>
    </Shell>
  );
}

/**
 * The person's rhythm: their last working days as tiles (oldest left), with the on-time share and the current
 * on-time streak worked out from the same days. Each tile opens its day.
 */
export function Rhythm({ days }) {
  const { data, loading } = days;
  const recent =
    data?.setup &&
    data.days
      .filter(
        (d) => d.date <= data.today && !['NON_WORKING', 'BEFORE_START', 'FUTURE', 'NOT_REQUIRED'].includes(d.state),
      )
      .slice(0, RHYTHM)
      .reverse();

  if (loading && !data) {
    return (
      <Shell>
        <Skeleton className="h-5 w-28" />
        <div className="mt-3 flex gap-1.5" role="status" aria-label="Loading…">
          {Array.from({ length: RHYTHM }, (_, i) => (
            <Skeleton key={`t-${i}`} className="h-12 flex-1 rounded-lg" />
          ))}
        </div>
      </Shell>
    );
  }
  if (!recent || recent.length === 0) {
    return (
      <Shell>
        <h2 className="text-[16px] font-semibold text-ink">Your rhythm</h2>
        <p className="mt-1 text-small text-ink-muted">Your working days will show here.</p>
      </Shell>
    );
  }

  const closed = recent.filter((d) => d.state !== 'DUE' && d.state !== 'EXCUSED');
  const onTime = closed.filter((d) => d.state === 'SUBMITTED').length;
  const share = closed.length ? Math.round((onTime / closed.length) * 100) : null;
  let streak = 0;
  for (const d of [...closed].reverse()) {
    if (d.state !== 'SUBMITTED') break;
    streak += 1;
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-ink">Your rhythm</h2>
        <p className="flex items-center gap-3 text-caption text-ink-muted">
          {share !== null && (
            <span>
              <strong className="font-mono text-small text-ink">{share}%</strong> on time
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Flame className={`size-3.5 ${streak ? 'text-warning-text' : ''}`} aria-hidden="true" />
            <strong className="font-mono text-small text-ink">{streak}</strong> day streak
          </span>
        </p>
      </div>
      <ol className="mt-3 flex gap-1.5" aria-label={`Your last ${recent.length} working days`}>
        {recent.map((day, i) => (
          <li key={day.date} className="op-rhythm-item min-w-0 flex-1" style={{ animationDelay: `${i * 55}ms` }}>
            <Link
              to={`/daily-updates/day/${day.date}`}
              title={`${formatDate(day.date)} · ${dayStateLabel(day.state).label}`}
              className={`op-rtile ${TILE[day.state] ?? 'op-tile-none'} flex h-12 flex-col items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`}
            >
              {/* The spoken name starts with the visible text (WCAG 2.5.3), then the full date and state. */}
              <span className="font-mono text-[13px] leading-none font-semibold">{Number(day.date.slice(8))}</span>
              <span className="mt-1 text-[10px] leading-none uppercase">
                {dayLetter.format(new Date(`${day.date}T12:00:00`))}
              </span>
              <span className="sr-only">{`, ${formatDate(day.date)}: ${dayStateLabel(day.state).label}`}</span>
            </Link>
          </li>
        ))}
      </ol>
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-caption text-ink-muted" aria-label="Colour key">
        {[
          ['op-tile-good', 'On time'],
          ['op-tile-watch', 'Late'],
          ['op-tile-bad', 'Missing'],
          ['op-tile-excused', 'Excused'],
          ['op-tile-due', 'Today'],
        ].map(([cls, label]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={`op-rtile ${cls} size-2.5 rounded-[3px]`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </Shell>
  );
}
