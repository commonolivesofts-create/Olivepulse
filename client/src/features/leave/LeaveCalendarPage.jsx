import { useCallback, useState } from 'react';
import { Alert } from '../../components/ui/Alert.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { RosterGrid } from '../../components/ui/RosterGrid.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { localToday, monthLabel, shiftMonth, thisMonth } from '../hrms/hrmsLabels.js';
import { leaveCell, leaveCoverage } from '../hrms/rosterData.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { fetchLeaveCalendar } from './leaveApi.js';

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
      {entityId && <Grid key={entityId} entityId={entityId} month={month} setMonth={setMonth} />}
    </>
  );
}

function Grid({ entityId, month, setMonth }) {
  const load = useCallback((signal) => fetchLeaveCalendar({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  if (loading && !data) return <Skeleton className="h-[420px] w-full rounded-[20px]" />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data) return null;
  return (
    <RosterGrid
      title="Who is away"
      subtitle={`${monthLabel(month)} · ${data.rows.length === 1 ? '1 person' : `${data.rows.length} people`} · select a day to open the request`}
      onPrev={() => setMonth(shiftMonth(month, -1))}
      onNext={() => setMonth(shiftMonth(month, 1))}
      legend={['leave', 'leavePending']}
      dates={data.dates}
      today={localToday()}
      caption={`Leave of the team, ${monthLabel(month)}`}
      rows={data.rows.map((row) => ({
        id: row.employee.id,
        name: row.employee.displayName,
        sub: row.employee.employeeCode,
        cells: row.days.map(leaveCell),
      }))}
      coverage={leaveCoverage(data.rows, data.dates)}
      coverageLabel="In (not on leave)"
      footer={
        data.rows.length === 0
          ? 'Nobody to show in this month.'
          : 'Filled = approved, outlined = waiting for approval, ½ = half a day.'
      }
    />
  );
}
