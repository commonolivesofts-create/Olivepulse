import { useCallback, useState } from 'react';
import { Download, FileSpreadsheet, Wallet } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { downloadLeaveBalanceReport, downloadLeaveRegister, fetchLeaveBalanceReport } from './leaveApi.js';
import { YEAR_OPTIONS, currentYear, days } from './leaveLabels.js';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'PENDING', label: 'Waiting for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

/** /hrms/leave/reports — balance and usage per person and type, and the register of requests (rows 121, 176). */
export function LeaveReportsPage() {
  useDocumentTitle('Leave reports');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Leave reports"
        description="From the leave entries and requests of the people you may see."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <div className="op-page">
          {hasPermission('leave_balances.view_team') && <Balances key={`b-${entityId}`} entityId={entityId} />}
          {(hasPermission('leave_requests.view_team') || hasPermission('leave_requests.approve_all')) && (
            <Register key={`r-${entityId}`} entityId={entityId} />
          )}
        </div>
      )}
    </>
  );
}

function Balances({ entityId }) {
  const [year, setYear] = useState(currentYear());
  const [flash, setFlash] = useState(null);
  const load = useCallback((signal) => fetchLeaveBalanceReport({ entityId, year }, signal), [entityId, year]);
  const { data, error, loading } = useApiData(load);
  const download = async () => {
    setFlash(null);
    try {
      await downloadLeaveBalanceReport({ entityId, year });
    } catch (err) {
      setFlash(err.message);
    }
  };
  return (
    <Panel
      title="Balance and usage"
      icon={Wallet}
      bodyClassName=""
      actions={
        <Button variant="secondary" icon={Download} onClick={download}>
          Download Excel
        </Button>
      }
    >
      <FilterBar>
        <FilterSelect label="Year" value={year} options={YEAR_OPTIONS} onChange={setYear} />
      </FilterBar>
      {(error || flash) && (
        <Alert tone="error" className="m-3">
          {error?.message ?? flash}
        </Alert>
      )}
      {loading && !data && <Spinner className="p-4" />}
      {data && data.rows.length === 0 && <EmptyState icon={Wallet} title="Nothing for this year" />}
      {data && data.rows.length > 0 && (
        <Table>
          <TableHead>
            <Th>Person</Th>
            <Th>Leave</Th>
            <Th className="text-right">Opening + carried</Th>
            <Th className="text-right">Credited</Th>
            <Th className="text-right">Adjusted</Th>
            <Th className="text-right">Taken</Th>
            <Th className="text-right">Expired</Th>
            <Th className="text-right">Balance</Th>
            <Th className="text-right">Waiting</Th>
            <Th className="text-right">Available</Th>
          </TableHead>
          <TableBody>
            {data.rows.map((r) => (
              <Tr key={`${r.employeeId}-${r.leaveCode}`}>
                <Td>
                  <span className="font-medium text-ink">{r.employeeName}</span>
                  <span className="block text-caption text-ink-muted">{r.employeeCode}</span>
                </Td>
                <Td className="text-ink">{r.leaveType}</Td>
                {[r.opening + r.carriedForward, r.accrued, r.adjusted, r.taken, r.expired].map((n, i) => (
                  <Td key={i} className="text-right font-mono text-ink-muted tabular-nums">
                    {days(n)}
                  </Td>
                ))}
                <Td
                  className={`text-right font-mono font-semibold tabular-nums ${r.balance < 0 ? 'text-danger-text' : 'text-ink'}`}
                >
                  {days(r.balance)}
                </Td>
                <Td className="text-right font-mono text-ink-muted tabular-nums">{days(r.pending)}</Td>
                <Td className="text-right font-mono text-ink tabular-nums">{days(r.available)}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function Register({ entityId }) {
  const year = currentYear();
  const [from, setFrom] = useState(`${year}-01-01`);
  const [to, setTo] = useState(`${year}-12-31`);
  const [status, setStatus] = useState('');
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    setFlash(null);
    try {
      await downloadLeaveRegister({ entityId, from, to, status });
    } catch (err) {
      setFlash(err.message);
    }
    setBusy(false);
  };
  return (
    <Panel title="Leave register" description="Every request in the period, as an Excel file." icon={FileSpreadsheet}>
      <div className="flex flex-col gap-3">
        {flash && <Alert tone="error">{flash}</Alert>}
        <FormGrid>
          <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <SelectField
            label="Status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            options={STATUS_OPTIONS}
          />
        </FormGrid>
        <div>
          <Button icon={Download} onClick={download} loading={busy}>
            Download register
          </Button>
        </div>
      </div>
    </Panel>
  );
}
