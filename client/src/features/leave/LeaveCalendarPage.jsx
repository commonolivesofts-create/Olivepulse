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
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { MonthNav } from '../hrms/MonthNav.jsx';
import { WEEKDAY_SHORT, isoWeekday, thisMonth } from '../hrms/hrmsLabels.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { fetchLeaveCalendar } from './leaveApi.js';
import { PART_LABEL } from './leaveLabels.js';

/** /hrms/leave/calendar — who is away when, for the team (spreadsheet row 121). */
export function LeaveCalendarPage() {
  useDocumentTitle('Leave calendar');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [month, setMonth] = useState(thisMonth());
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Leave calendar"
        description="Approved leave and leave waiting for approval, per person and day."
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
  const load = useCallback((signal) => fetchLeaveCalendar({ entityId, month }, signal), [entityId, month]);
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
  if (data.rows.length === 0) return <EmptyState icon={CalendarRange} title="Nobody to show in this month" />;
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="glass relative overflow-x-auto rounded-2xl">
        <table className="w-full text-left">
          <caption className="sr-only">Leave of the team</caption>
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
                  const first = day.leave[0];
                  const approved = day.leave.some((l) => l.status === 'APPROVED');
                  const label = day.leave
                    .map(
                      (l) =>
                        `${l.name} (${PART_LABEL[l.part].toLowerCase()}, ${l.status === 'APPROVED' ? 'approved' : 'waiting'})`,
                    )
                    .join('; ');
                  return (
                    <td
                      key={day.date}
                      className={`px-1 py-1.5 text-center font-mono text-caption whitespace-nowrap ${
                        first ? (approved ? 'bg-info-soft text-info' : 'bg-warning-soft text-warning-text') : ''
                      }`}
                    >
                      {first && (
                        <Link
                          to={`/hrms/leave/requests/${first.requestId}`}
                          aria-label={`${formatDate(day.date)}: ${label}`}
                          title={`${formatDate(day.date)}: ${label}`}
                          className={`inline-flex min-h-6 min-w-6 items-center justify-center rounded-md hover:underline focus-visible:outline-2 focus-visible:outline-primary ${approved ? 'font-semibold' : 'italic'}`}
                        >
                          {first.code}
                          {first.part !== 'FULL' ? '½' : ''}
                        </Link>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-small text-ink-muted">
        Bold = approved, italic = waiting for approval, ½ = half a day. Select a day to open the request.
      </p>
    </div>
  );
}
