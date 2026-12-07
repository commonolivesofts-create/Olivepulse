import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { BarChart3, Download } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { downloadAttendanceReport, fetchAttendanceReport } from './hrmsApi.js';
import { ATTENDANCE_STATUS, dayLink, formatMinutes, localToday, thisMonth } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

const REPORTS = [
  { value: 'days', label: 'Daily / monthly attendance' },
  { value: 'late', label: 'Late arrivals' },
  { value: 'early', label: 'Early departures' },
  { value: 'short', label: 'Short hours' },
  { value: 'missing', label: 'Missing punches' },
  { value: 'review', label: 'Days to check' },
  { value: 'corrections', label: 'Manual corrections and imports' },
];
const request = (report) =>
  report === 'corrections'
    ? { kind: 'corrections', type: undefined }
    : { kind: 'days', type: report === 'days' ? undefined : report };

/** /hrms/attendance/reports — attendance reports with Excel download (spreadsheet rows 173, 174, 181, 182). */
export function AttendanceReportsPage() {
  useDocumentTitle('Attendance reports');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [report, setReport] = useState('days');
  const [from, setFrom] = useState(`${thisMonth()}-01`);
  const [to, setTo] = useState(localToday());
  const [flash, setFlash] = useState(null);
  const { kind, type } = request(report);

  const download = async () => {
    setFlash(null);
    try {
      await downloadAttendanceReport(kind, { entityId, from, to, type });
    } catch (err) {
      setFlash(err.message);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Attendance reports"
        description="From the saved results of each day, for the people you may see. At most 62 days at once."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {entityId && (
              <Button variant="secondary" icon={Download} onClick={download}>
                Download Excel
              </Button>
            )}
          </>
        }
      />
      {(error || flash) && <Alert tone="error">{error?.message ?? flash}</Alert>}
      {entityId && (
        <Panel bodyClassName="">
          <FilterBar>
            <FilterSelect label="Report" value={report} options={REPORTS} onChange={setReport} />
            <TextField
              label="From"
              hideLabel
              type="date"
              value={from}
              onChange={(e) => e.target.value && setFrom(e.target.value)}
            />
            <TextField
              label="To"
              hideLabel
              type="date"
              value={to}
              onChange={(e) => e.target.value && setTo(e.target.value)}
            />
          </FilterBar>
          <Report
            key={`${entityId}-${report}-${from}-${to}`}
            entityId={entityId}
            kind={kind}
            type={type}
            from={from}
            to={to}
          />
        </Panel>
      )}
    </>
  );
}

function Report({ entityId, kind, type, from, to }) {
  const load = useCallback(
    (signal) => fetchAttendanceReport(kind, { entityId, from, to, type }, signal),
    [entityId, kind, type, from, to],
  );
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
  if (data.rows.length === 0) return <EmptyState icon={BarChart3} title="Nothing in this period" />;
  return kind === 'corrections' ? (
    <Corrections data={data} entityId={entityId} />
  ) : (
    <Days data={data} entityId={entityId} />
  );
}

function Days({ data, entityId }) {
  return (
    <>
      <p className="px-4 pt-3 text-small text-ink-muted">
        {data.totals.days} day(s) · worked {formatMinutes(data.totals.workedMinutes)} · late counted{' '}
        {data.totals.lateApplicableMinutes} min · short {formatMinutes(data.totals.shortMinutes)} · payable{' '}
        {data.totals.payableUnits}
      </p>
      <Table stack>
        <TableHead>
          <Th>Person</Th>
          <Th>Date</Th>
          <Th>In</Th>
          <Th>Out</Th>
          <Th>Worked</Th>
          <Th>Late</Th>
          <Th>Early</Th>
          <Th>Short</Th>
          <Th>Result</Th>
        </TableHead>
        <TableBody>
          {data.rows.map((r) => (
            <Tr key={`${r.employeeId}-${r.date}`}>
              <Td>
                <span className="font-medium text-ink">{r.employeeName}</span>
                <span className="mt-0.5 block text-caption text-ink-muted">{r.employeeCode}</span>
              </Td>
              <Td className="whitespace-nowrap">
                <Link
                  to={dayLink(entityId, r.employeeId, r.date)}
                  className="text-ink hover:text-primary hover:underline"
                >
                  {formatDate(r.date)}
                </Link>
              </Td>
              <Td className="font-mono text-ink tabular-nums">{r.in || '—'}</Td>
              <Td className="font-mono text-ink tabular-nums">{r.out || '—'}</Td>
              <Td className="text-ink-muted">{formatMinutes(r.workedMinutes)}</Td>
              <Td className="font-mono text-ink-muted tabular-nums">
                {r.lateMinutes ? `${r.lateMinutes} (${r.lateApplicableMinutes})` : '—'}
              </Td>
              <Td className="font-mono text-ink-muted tabular-nums">
                {r.earlyMinutes ? `${r.earlyMinutes} (${r.earlyApplicableMinutes})` : '—'}
              </Td>
              <Td className="text-ink-muted">{r.shortMinutes ? formatMinutes(r.shortMinutes) : '—'}</Td>
              <Td>
                <span className="inline-flex flex-wrap gap-1">
                  <Badge tone={ATTENDANCE_STATUS[r.status]?.tone ?? 'neutral'}>{r.statusLabel}</Badge>
                  {r.needsReview && <Badge tone="warning">Check</Badge>}
                  {r.corrected && <Badge tone="info">Corrected</Badge>}
                </span>
              </Td>
            </Tr>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

function Corrections({ data, entityId }) {
  return (
    <Table stack>
      <TableHead>
        <Th>Person</Th>
        <Th>Date</Th>
        <Th>Change</Th>
        <Th>By</Th>
        <Th>When</Th>
        <Th>Reason</Th>
      </TableHead>
      <TableBody>
        {data.rows.map((r) => (
          <Tr key={r.id}>
            <Td>
              <span className="font-medium text-ink">{r.employeeName}</span>
              <span className="mt-0.5 block text-caption text-ink-muted">{r.employeeCode}</span>
            </Td>
            <Td className="whitespace-nowrap">
              <Link
                to={dayLink(entityId, r.employeeId, r.date)}
                className="text-ink hover:text-primary hover:underline"
              >
                {formatDate(r.date)}
              </Link>
            </Td>
            <Td className="text-ink-muted">
              {r.statusBefore ? `${r.statusBefore} → ${r.statusAfter}` : `New: ${r.statusAfter}`}
            </Td>
            <Td className="text-ink-muted">{r.changedBy}</Td>
            <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(r.changedAt)}</Td>
            <Td className="text-ink-muted">{r.reason || '—'}</Td>
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}
