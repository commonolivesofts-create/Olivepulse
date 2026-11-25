import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { AttendanceStatusBadge } from './AttendanceBadges.jsx';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { MonthNav } from './MonthNav.jsx';
import { fetchAttendanceMonth } from './hrmsApi.js';
import { dayLink, formatMinutes, thisMonth, timeIn } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

/** /hrms/my-attendance — my month, read-only (spreadsheet row 132). Corrections are made by HR. */
export function MyAttendancePage() {
  useDocumentTitle('My attendance');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [month, setMonth] = useState(thisMonth());
  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="My attendance"
        description="Your punches, hours and results. If something is wrong, ask HR to correct it."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {context && !entityId && <Alert tone="info">You are not assigned to an entity yet.</Alert>}
      {entityId && (
        <Panel bodyClassName="">
          <FilterBar>
            <MonthNav month={month} onChange={setMonth} />
          </FilterBar>
          <Month key={`${entityId}-${month}`} entityId={entityId} month={month} />
        </Panel>
      )}
    </>
  );
}

function Month({ entityId, month }) {
  const load = useCallback((signal) => fetchAttendanceMonth({ entityId, month }, signal), [entityId, month]);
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
  const tz = data.entity.timezone;
  const rows = data.rows.filter((r) => r.dayType !== 'NOT_ASSIGNED' && r.date <= data.today);
  const by = data.totals.byStatus;
  return (
    <div className="flex flex-col gap-4 p-4">
      <StatGrid
        columns={4}
        items={[
          { label: 'Present', value: by.PRESENT ?? 0 },
          { label: 'Half days', value: by.HALF_DAY ?? 0, tone: 'warning' },
          { label: 'Absent', value: by.ABSENT ?? 0, tone: 'danger' },
          { label: 'To be checked', value: data.totals.needsReview, tone: 'warning' },
        ]}
      />
      <p className="text-small text-ink-muted">
        Worked this month: {formatMinutes(data.totals.workedMinutes)} · payable days so far: {data.totals.payableUnits}{' '}
        (provisional until the month is approved).
      </p>
      {rows.length === 0 ? (
        <p className="text-ink-muted">No days to show for this month yet.</p>
      ) : (
        <Table stack>
          <TableHead>
            <Th>Date</Th>
            <Th>Shift</Th>
            <Th>In</Th>
            <Th>Out</Th>
            <Th>Worked</Th>
            <Th>Late</Th>
            <Th>Result</Th>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.date}>
                <Td>
                  <Link
                    to={dayLink(entityId, data.employee.id, r.date)}
                    className="font-medium text-ink hover:text-primary hover:underline"
                  >
                    {formatDate(r.date)}
                  </Link>
                </Td>
                <Td className="font-mono whitespace-nowrap text-ink-muted">
                  {r.timing ? `${r.timing.start}–${r.timing.end}` : '—'}
                </Td>
                <Td className="font-mono text-ink tabular-nums">{timeIn(r.day?.effectiveInAt, tz, r.date)}</Td>
                <Td className="font-mono text-ink tabular-nums">{timeIn(r.day?.effectiveOutAt, tz, r.date)}</Td>
                <Td className="text-ink-muted">{r.day ? formatMinutes(r.day.workedMinutes) : '—'}</Td>
                <Td className="font-mono text-ink-muted tabular-nums">
                  {r.day?.lateApplicableMinutes ? `${r.day.lateApplicableMinutes} min` : '—'}
                </Td>
                <Td>
                  <AttendanceStatusBadge day={r.day} dayType={r.dayType} />
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
