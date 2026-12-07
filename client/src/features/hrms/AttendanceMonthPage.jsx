import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { CalendarRange } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { MonthNav } from './MonthNav.jsx';
import { fetchAttendanceTeamMonth } from './hrmsApi.js';
import { ATTENDANCE_STATUS, DAY_TYPES, WEEKDAY_SHORT, dayLink, isoWeekday, thisMonth } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

/** Short codes for the grid; the full name is in each cell's label. */
const SHORT = {
  PRESENT: 'P',
  HALF_DAY: '½',
  ABSENT: 'A',
  LEAVE: 'L',
  HOLIDAY: 'H',
  WEEK_OFF: 'W',
  MISSING_PUNCH: 'M',
  PENDING: '?',
};
const TONE_CLASS = {
  success: 'text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
  info: 'text-info',
  neutral: 'text-ink-muted',
};

/** /hrms/attendance/month — the monthly team calendar (spreadsheet row 87). */
export function AttendanceMonthPage() {
  useDocumentTitle('Attendance month');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [month, setMonth] = useState(thisMonth());
  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Attendance month"
        description="Everyone in your scope, day by day. Days that still need checking are not final."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <Panel bodyClassName="">
          <FilterBar>
            <MonthNav month={month} onChange={setMonth} />
          </FilterBar>
          <Grid key={`${entityId}-${month}`} entityId={entityId} month={month} />
        </Panel>
      )}
    </>
  );
}

function Grid({ entityId, month }) {
  const load = useCallback((signal) => fetchAttendanceTeamMonth({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  if (loading && !data) return <Spinner className="p-4" />;
  if (error) {
    return (
      <Alert tone="error" className="m-3">
        {error.message}
      </Alert>
    );
  }
  if (!data) return null;
  if (data.rows.length === 0) {
    return (
      <EmptyState icon={CalendarRange} title="Nobody to show">
        Nobody in your scope is assigned to this entity in this month.
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="glass relative overflow-x-auto rounded-2xl">
        <table className="w-full text-left">
          <caption className="sr-only">Attendance of the team</caption>
          <thead className="bg-surface-alt/60 font-mono text-overline tracking-wider text-ink-muted uppercase">
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-surface-alt px-3 py-2 font-medium">
                Person
              </th>
              {data.dates.map((date) => (
                <th key={date} scope="col" className="px-1 py-2 text-center font-medium">
                  <span className="block">{WEEKDAY_SHORT[isoWeekday(date) - 1].slice(0, 2)}</span>
                  <span className="block text-ink tabular-nums">{Number(date.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.rows.map((row) => (
              <tr key={row.employee.id}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-surface px-3 py-2 text-left font-medium whitespace-nowrap text-ink"
                >
                  {row.employee.displayName}
                </th>
                {row.days.map((day) => (
                  <Cell key={day.date} day={day} entityId={entityId} employeeId={row.employee.id} today={data.today} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-small text-ink-muted">
        P present · ½ half day · A absent · M missing punch · ? pending · W weekly off · H holiday · · not calculated ·
        underlined = needs checking. Select a day to open it.
      </p>
    </div>
  );
}

function Cell({ day, entityId, employeeId, today }) {
  const base = 'px-1 py-1.5 text-center font-mono text-caption whitespace-nowrap';
  if (day.dayType === 'NOT_ASSIGNED' || day.date > today) {
    const plan = day.dayType === 'WEEK_OFF' ? 'W' : day.dayType === 'HOLIDAY' ? 'H' : '';
    return <td className={`${base} bg-surface-alt/60 text-ink-muted`}>{plan}</td>;
  }
  const status = day.statusCode ? ATTENDANCE_STATUS[day.statusCode] : null;
  const label = status?.label ?? (day.dayType === 'WORKDAY' ? 'Not calculated' : DAY_TYPES[day.dayType]?.label);
  const text = day.statusCode
    ? SHORT[day.statusCode]
    : day.dayType === 'WEEK_OFF'
      ? 'W'
      : day.dayType === 'HOLIDAY'
        ? 'H'
        : '·';
  return (
    <td className={`${base} ${TONE_CLASS[status?.tone ?? 'neutral']}`}>
      <Link
        to={dayLink(entityId, employeeId, day.date)}
        aria-label={`${formatDate(day.date)}: ${label}${day.needsReview ? ', needs checking' : ''}`}
        title={`${formatDate(day.date)}: ${label}`}
        className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded-md hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-primary ${day.needsReview ? 'font-semibold underline' : ''}`}
      >
        {text}
      </Link>
    </td>
  );
}
