import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Calculator, ClipboardList } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { PulseStrip } from '../../components/ui/PulseStrip.jsx';
import { useColumnVisibility } from '../../components/ui/columnVisibility.js';
import { ColumnChooser, DensityToggle } from '../../components/ui/TableTools.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { AttendanceStatusBadge } from './AttendanceBadges.jsx';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchRegister, recalculateAttendance } from './hrmsApi.js';
import { dayLink, formatMinutes, localToday, minutesOf, timeIn } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

/** Columns of the register; Person and Result are always shown (Grove, Stage 16E). */
const COLUMNS = [
  { key: 'person', label: 'Person', required: true },
  { key: 'shift', label: 'Shift' },
  { key: 'in', label: 'In' },
  { key: 'out', label: 'Out' },
  { key: 'day', label: 'Day (pulse strip)' },
  { key: 'worked', label: 'Worked' },
  { key: 'late', label: 'Late' },
  { key: 'result', label: 'Result', required: true },
];

/** /hrms/attendance — the daily attendance register (spreadsheet row 86). The date lives in the URL. */
export function AttendanceRegisterPage() {
  useDocumentTitle('Attendance');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? localToday();
  const [version, setVersion] = useState(0);
  const [recalculating, setRecalculating] = useState(false);
  const [flash, setFlash] = useState(null);
  const columns = useColumnVisibility('attendance-register', COLUMNS);

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Attendance"
        description="One row per person and day. Days are calculated when attendance is entered, or with Calculate."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {hasPermission('attendance.recalculate') && entityId && (
              <Button variant="secondary" icon={Calculator} onClick={() => setRecalculating(true)}>
                Calculate
              </Button>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      {entityId && (
        <Panel bodyClassName="">
          <FilterBar>
            <TextField
              label="Date"
              hideLabel
              type="date"
              value={date}
              onChange={(e) => e.target.value && setParams({ date: e.target.value })}
            />
            <div className="col-span-2 flex flex-wrap items-center gap-2 sm:ml-auto">
              <DensityToggle />
              <ColumnChooser columns={COLUMNS} shown={columns.shown} onChange={columns.setShown} />
            </div>
          </FilterBar>
          <Register key={`${entityId}-${date}-${version}`} entityId={entityId} date={date} isShown={columns.isShown} />
        </Panel>
      )}
      {recalculating && (
        <RecalculateDialog
          entityId={entityId}
          date={date}
          onClose={() => setRecalculating(false)}
          onDone={(message) => {
            setRecalculating(false);
            setFlash({ tone: 'success', message });
            setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

function Register({ entityId, date, isShown }) {
  const load = useCallback((signal) => fetchRegister({ entityId, date }, signal), [entityId, date]);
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
      <EmptyState icon={ClipboardList} title="Nobody to show">
        Nobody in your scope is assigned to this entity on this date.
      </EmptyState>
    );
  }
  const tz = data.entity.timezone;
  // While the day is running, the worked bar of someone still in ends at the current time.
  const now = date === localToday() ? minutesOf(timeIn(new Date().toISOString(), tz)) : null;
  return (
    <>
      {data.isFuture && (
        <Alert tone="info" className="m-3">
          This date is in the future: only the plan is shown.
        </Alert>
      )}
      <Table stack busy={loading} maxHeight="max-h-[70vh]">
        <TableHead>
          <Th>Person</Th>
          {isShown('shift') && <Th>Shift</Th>}
          {isShown('in') && <Th>In</Th>}
          {isShown('out') && <Th>Out</Th>}
          {isShown('day') && <Th className="min-w-56">Day</Th>}
          {isShown('worked') && <Th>Worked</Th>}
          {isShown('late') && <Th>Late</Th>}
          <Th>Result</Th>
        </TableHead>
        <TableBody>
          {data.rows.map(({ employee, schedule, day }) => (
            <Tr key={employee.id}>
              <Td>
                <Link
                  to={dayLink(entityId, employee.id, date)}
                  className="font-medium text-ink hover:text-primary hover:underline"
                >
                  {employee.displayName}
                </Link>
                <span className="mt-0.5 block text-caption text-ink-muted">{employee.employeeCode}</span>
              </Td>
              {isShown('shift') && (
                <Td className="font-mono whitespace-nowrap text-ink-muted">
                  {schedule.timing ? `${schedule.shift.code} ${schedule.timing.start}–${schedule.timing.end}` : '—'}
                </Td>
              )}
              {isShown('in') && (
                <Td className="font-mono text-ink tabular-nums">{timeIn(day?.effectiveInAt, tz, date)}</Td>
              )}
              {isShown('out') && (
                <Td className="font-mono text-ink tabular-nums">{timeIn(day?.effectiveOutAt, tz, date)}</Td>
              )}
              {isShown('day') && (
                <Td>
                  <DayStrip schedule={schedule} day={day} tz={tz} date={date} now={now} />
                </Td>
              )}
              {isShown('worked') && <Td className="text-ink-muted">{day ? formatMinutes(day.workedMinutes) : '—'}</Td>}
              {isShown('late') && (
                <Td className="font-mono text-ink-muted tabular-nums">
                  {day?.lateApplicableMinutes ? `${day.lateApplicableMinutes} min` : '—'}
                </Td>
              )}
              <Td>
                <AttendanceStatusBadge day={day} dayType={schedule.dayType} />
              </Td>
            </Tr>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

/** One person's day as a pulse strip: shift band, worked time, punches. Nothing when there is no shift. */
function DayStrip({ schedule, day, tz, date, now }) {
  const start = minutesOf(schedule.timing?.start);
  let end = minutesOf(schedule.timing?.end);
  if (start === null || end === null) return <span className="text-ink-muted">—</span>;
  if (end <= start) end += 1440; // overnight shift
  const inAt = minutesOf(timeIn(day?.effectiveInAt, tz, date));
  const outAt = minutesOf(timeIn(day?.effectiveOutAt, tz, date));
  return (
    <PulseStrip
      shiftStart={start}
      shiftEnd={end}
      inAt={inAt}
      outAt={outAt}
      now={outAt === null && now !== null && inAt !== null && now > inAt ? now : undefined}
      late={Boolean(day?.lateApplicableMinutes)}
      missingPunch={day?.statusCode === 'MISSING_PUNCH'}
      dayStart={Math.min(360, start)}
      dayEnd={Math.max(1440, end)}
    />
  );
}

function RecalculateDialog({ entityId, date, onClose, onDone }) {
  const [from, setFrom] = useState(date);
  const [to, setTo] = useState(date);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { message } = await recalculateAttendance({ entityId: Number(entityId), from, to });
      onDone(message);
    } catch (err) {
      setError(err.fieldErrors?.to ?? err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title="Calculate attendance"
      description="Calculates every person of the entity for these dates from their punches. Days without punches become absent. Manual corrections are kept. At most 31 days; future dates are skipped."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Calculator} onClick={run} loading={busy}>
            Calculate
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error">{error}</Alert>}
        <FormGrid>
          <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </FormGrid>
      </div>
    </Dialog>
  );
}
