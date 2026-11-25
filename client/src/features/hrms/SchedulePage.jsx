import { useCallback, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchSchedule, fetchTeamSchedule } from './hrmsApi.js';
import { DAY_TYPES, WEEKDAY_SHORT, holidayTypeLabel, thisMonth } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

const shiftMonth = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (month) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
const isoWeekday = (date) => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
};

/** /hrms/calendar — shifts, weekly offs and holidays together (spreadsheet rows 48 and 133). */
export function SchedulePage() {
  useDocumentTitle('Shift calendar');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canTeam = hasPermission('work_schedule.view_team');
  const canOwn = hasPermission('work_schedule.view_own');
  const [view, setView] = useState(canOwn ? 'mine' : 'team');
  const [month, setMonth] = useState(thisMonth());

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Shift calendar"
        description="Workdays with their hours, weekly offs and holidays."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {context && !entityId && <Alert tone="info">You are not assigned to an entity yet.</Alert>}
      {entityId && (
        <Panel bodyClassName="">
          <FilterBar>
            {canTeam && canOwn && (
              <Segmented
                label="Whose calendar"
                value={view}
                onChange={setView}
                options={[
                  { value: 'mine', label: 'Mine' },
                  { value: 'team', label: 'Team' },
                ]}
              />
            )}
            <span className="flex items-center gap-1">
              <Button
                variant="ghost"
                icon={ChevronLeft}
                iconOnly
                label="Previous month"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
              />
              <span className="min-w-36 text-center font-medium text-ink" aria-live="polite">
                {monthLabel(month)}
              </span>
              <Button
                variant="ghost"
                icon={ChevronRight}
                iconOnly
                label="Next month"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
              />
            </span>
          </FilterBar>
          {view === 'mine' ? (
            <MyMonth key={`${entityId}-${month}`} entityId={entityId} month={month} />
          ) : (
            <TeamMonth key={`${entityId}-${month}`} entityId={entityId} month={month} />
          )}
        </Panel>
      )}
    </>
  );
}

function MyMonth({ entityId, month }) {
  const load = useCallback((signal) => fetchSchedule({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  if (loading && !data) return <Spinner className="p-4" />;
  if (error)
    return (
      <Alert tone="error" className="m-3">
        {error.message}
      </Alert>
    );
  if (!data) return null;
  const lead = isoWeekday(data.days[0].date) - 1;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div
        className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-line bg-line max-md:hidden"
        aria-hidden="true"
      >
        {WEEKDAY_SHORT.map((d) => (
          <div
            key={d}
            className="bg-surface-alt px-2 py-1.5 font-mono text-overline tracking-wider text-ink-muted uppercase"
          >
            {d}
          </div>
        ))}
      </div>
      <ol className="grid grid-cols-1 gap-2 md:grid-cols-7">
        {Array.from({ length: lead }, (_, i) => (
          <li key={`lead-${i}`} className="max-md:hidden" aria-hidden="true" />
        ))}
        {data.days.map((day) => (
          <DayCell key={day.date} day={day} />
        ))}
      </ol>
      <Legend />
    </div>
  );
}

function DayCell({ day }) {
  const kind = DAY_TYPES[day.dayType];
  const muted = day.dayType !== 'WORKDAY';
  return (
    <li
      className={`flex min-h-24 flex-col gap-1 rounded-xl border border-line p-2 ${muted ? 'bg-surface-alt/60' : 'bg-surface'}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-mono text-small font-semibold text-ink tabular-nums">
          <span className="md:hidden">{formatDate(day.date)}</span>
          <span className="max-md:hidden">{Number(day.date.slice(8))}</span>
        </span>
        {day.dayType !== 'WORKDAY' && <Badge tone={kind.tone}>{kind.label}</Badge>}
      </span>
      {day.dayType === 'WORKDAY' && day.timing && (
        <>
          <span className="font-mono text-small text-ink tabular-nums">
            {day.timing.start}–{day.timing.end}
          </span>
          <span className="flex flex-wrap items-center gap-1 text-caption text-ink-muted">
            {day.shift.code}
            {day.source === 'TEMPORARY' && <Badge tone="info">Temporary</Badge>}
            {day.timing.overnight && <span>· next day</span>}
          </span>
        </>
      )}
      {day.holiday && (
        <span className="text-caption text-ink-muted">
          {day.holiday.name} · {holidayTypeLabel(day.holiday.type)}
        </span>
      )}
    </li>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Legend">
      {['WEEK_OFF', 'HOLIDAY', 'NO_SHIFT', 'NOT_ASSIGNED'].map((key) => (
        <li key={key}>
          <Badge tone={DAY_TYPES[key].tone}>{DAY_TYPES[key].label}</Badge>
        </li>
      ))}
    </ul>
  );
}

function TeamMonth({ entityId, month }) {
  const load = useCallback((signal) => fetchTeamSchedule({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  if (loading && !data) return <Spinner className="p-4" />;
  if (error)
    return (
      <Alert tone="error" className="m-3">
        {error.message}
      </Alert>
    );
  if (!data) return null;
  if (data.rows.length === 0) {
    return (
      <EmptyState icon={CalendarDays} title="Nobody to show">
        Nobody in your team is assigned to this entity in this month.
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="relative overflow-x-auto rounded-xl border border-line">
        <table className="w-full text-left">
          <caption className="sr-only">Shift calendar of the team for {monthLabel(month)}</caption>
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
                {row.days.map((day) => {
                  const kind = DAY_TYPES[day.dayType];
                  const text = day.dayType === 'WORKDAY' ? day.shiftCode : kind.short;
                  return (
                    <td
                      key={day.date}
                      title={`${formatDate(day.date)}: ${kind.label}${day.shiftCode ? ` · ${day.shiftCode}` : ''}`}
                      className={`px-1 py-2 text-center font-mono text-caption whitespace-nowrap ${
                        day.dayType !== 'WORKDAY'
                          ? 'bg-surface-alt/60 text-ink-muted'
                          : day.source === 'TEMPORARY'
                            ? 'font-semibold text-primary underline'
                            : 'text-ink'
                      }`}
                    >
                      {text || <span className="sr-only">{kind.label}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.holidays.length > 0 && (
        <p className="text-small text-ink-muted">
          Holidays: {data.holidays.map((h) => `${formatDate(h.date)} ${h.name}`).join(' · ')}
        </p>
      )}
      <p className="text-small text-ink-muted">
        Underlined shift codes are temporary shifts. Off = weekly off, Hol = holiday, — = no shift, empty = not in this
        entity.
      </p>
    </div>
  );
}
