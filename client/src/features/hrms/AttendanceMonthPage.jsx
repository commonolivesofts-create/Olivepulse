import { useCallback, useState } from 'react';
import { Alert } from '../../components/ui/Alert.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { RosterGrid } from '../../components/ui/RosterGrid.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchAttendanceTeamMonth } from './hrmsApi.js';
import { dayLink, monthLabel, shiftMonth, thisMonth } from './hrmsLabels.js';
import { attendanceCell, attendanceCoverage } from './rosterData.js';
import { useActiveEntity } from './useActiveEntity.js';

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
      {entityId && <Grid key={entityId} entityId={entityId} month={month} setMonth={setMonth} />}
    </>
  );
}

function Grid({ entityId, month, setMonth }) {
  const load = useCallback((signal) => fetchAttendanceTeamMonth({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  if (loading && !data) return <Skeleton className="h-[420px] w-full rounded-[20px]" />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data) return null;
  const link = (employeeId) => (date) => dayLink(entityId, employeeId, date);
  return (
    <RosterGrid
      title="Roster & attendance"
      subtitle={`${monthLabel(month)} · ${data.rows.length === 1 ? '1 person' : `${data.rows.length} people`} · select a day to open it`}
      onPrev={() => setMonth(shiftMonth(month, -1))}
      onNext={() => setMonth(shiftMonth(month, 1))}
      legend={['present', 'late', 'leave', 'absent', 'missing', 'review', 'scheduled', 'holiday']}
      dates={data.dates}
      today={data.today}
      caption={`Attendance of the team, ${monthLabel(month)}`}
      rows={data.rows.map((row) => ({
        id: row.employee.id,
        name: row.employee.displayName,
        sub: row.employee.employeeCode,
        cells: row.days.map((d) => attendanceCell(d, data.today, link(row.employee.id))),
      }))}
      coverage={attendanceCoverage(data.rows, data.dates, data.today)}
      footer={
        data.rows.length === 0
          ? 'Nobody in your scope is assigned to this entity in this month.'
          : 'Present and late days show the first check-in. Underlined days still need checking and are not final.'
      }
    />
  );
}
