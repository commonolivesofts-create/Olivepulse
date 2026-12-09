import { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { RosterGrid } from '../../components/ui/RosterGrid.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchSchedule, fetchTeamSchedule, listShifts } from './hrmsApi.js';
import { scheduleCell, scheduleCoverage, shiftCards } from './rosterData.js';
import {
  DAY_TYPES,
  WEEKDAY_SHORT,
  holidayTypeLabel,
  isoWeekday,
  localToday,
  monthLabel,
  shiftMonth,
  thisMonth,
} from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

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
        <>
          {canTeam && canOwn && (
            <div className="mb-4">
              <Segmented
                label="Whose calendar"
                value={view}
                onChange={setView}
                options={[
                  { value: 'mine', label: 'Mine' },
                  { value: 'team', label: 'Team' },
                ]}
              />
            </div>
          )}
          {view === 'mine' ? (
            <Panel bodyClassName="">
              <FilterBar>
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
              <MyMonth key={`${entityId}-${month}`} entityId={entityId} month={month} />
            </Panel>
          ) : (
            <TeamMonth key={entityId} entityId={entityId} month={month} setMonth={setMonth} />
          )}
        </>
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
        className="glass grid grid-cols-7 gap-px overflow-hidden rounded-2xl bg-line max-md:hidden"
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

function TeamMonth({ entityId, month, setMonth }) {
  const load = useCallback((signal) => fetchTeamSchedule({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  const loadShifts = useCallback((signal) => listShifts(entityId, signal), [entityId]);
  const shifts = useApiData(loadShifts);
  if (loading && !data) return <Skeleton className="h-[420px] w-full rounded-[20px]" />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data) return null;
  const today = localToday();
  const cards = shiftCards(shifts.data ?? [], data.rows, today);
  return (
    <div className="flex flex-col gap-4">
      {cards.length > 0 && (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Shifts this week">
          {cards.map((c, i) => (
            <li
              key={c.id}
              className="op-up flex flex-wrap items-center gap-3.5 rounded-[20px] border border-line bg-surface px-5 py-[18px] shadow-[0_14px_34px_-22px_var(--color-glass-shadow)]"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <span className="flex size-[46px] shrink-0 items-center justify-center rounded-[14px] bg-primary-soft text-primary">
                <Icon name={c.icon} size={23} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-ink">{c.name}</span>
                <span className="mt-1.5 block font-mono text-[12px] text-ink-muted">{c.time}</span>
              </span>
              <span className="ml-auto text-right">
                <span className="block font-heading text-[28px] leading-none font-bold tracking-[-0.03em] tabular-nums">
                  {c.count}
                </span>
                <span className="mt-1 block text-[11.5px] text-ink-faint">rostered this week</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <RosterGrid
        title="Team shifts"
        subtitle={`${monthLabel(month)} · ${data.rows.length === 1 ? '1 person' : `${data.rows.length} people`}`}
        onPrev={() => setMonth(shiftMonth(month, -1))}
        onNext={() => setMonth(shiftMonth(month, 1))}
        legend={['scheduled', 'temporary', 'off', 'holiday']}
        dates={data.dates}
        today={today}
        caption={`Shift calendar of the team for ${monthLabel(month)}`}
        rows={data.rows.map((row) => ({
          id: row.employee.id,
          name: row.employee.displayName,
          sub: row.employee.employeeCode,
          cells: row.days.map(scheduleCell),
        }))}
        coverage={scheduleCoverage(data.rows, data.dates)}
        coverageLabel="Rostered"
        footer={
          data.rows.length === 0
            ? 'Nobody in your team is assigned to this entity in this month.'
            : data.holidays.length > 0
              ? `Holidays: ${data.holidays.map((h) => `${formatDate(h.date)} ${h.name}`).join(' · ')}`
              : 'Cells show the shift code; outlined codes are temporary shifts; — = no shift.'
        }
      />
    </div>
  );
}
