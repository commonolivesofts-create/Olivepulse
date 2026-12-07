import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Wallet } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useAuth } from '../auth/authContext.js';
import { LeaveCreditsPanel } from './LeaveCreditsPanel.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { fetchTeamLeaveBalances } from './leaveApi.js';
import { YEAR_OPTIONS, currentYear, days } from './leaveLabels.js';

/** /hrms/leave/balances — everyone's balance per leave type for a year (spreadsheet row 121). */
export function LeaveBalancesPage() {
  useDocumentTitle('Leave balances');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [year, setYear] = useState(currentYear());
  const [version, setVersion] = useState(0);
  const { hasPermission } = useAuth();
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Leave balances"
        description="Days left per person and leave type. Open a person to see every entry and to adjust."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <Panel bodyClassName="">
          <FilterBar>
            <FilterSelect label="Year" value={year} options={YEAR_OPTIONS} onChange={setYear} />
          </FilterBar>
          <Grid key={`${entityId}-${year}-${version}`} entityId={entityId} year={year} />
        </Panel>
      )}
      {entityId && hasPermission('leave_balances.adjust') && (
        <LeaveCreditsPanel key={entityId} entityId={entityId} onPosted={() => setVersion((v) => v + 1)} />
      )}
    </>
  );
}

function Grid({ entityId, year }) {
  const load = useCallback((signal) => fetchTeamLeaveBalances({ entityId, year }, signal), [entityId, year]);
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
  if (data.types.length === 0) {
    return (
      <EmptyState icon={Wallet} title="No leave types yet">
        Set up the leave types first (Leave setup).
      </EmptyState>
    );
  }
  if (data.rows.length === 0) return <EmptyState icon={Wallet} title="Nobody in this entity in this year" />;
  return (
    <Table stack>
      <TableHead>
        <Th>Person</Th>
        {data.types.map((t) => (
          <Th key={t.id} className="text-right">
            {t.code}
          </Th>
        ))}
      </TableHead>
      <TableBody>
        {data.rows.map((row) => (
          <Tr key={row.employee.id}>
            <Td>
              <Link
                to={`/hrms/leave/balances/${row.employee.id}?entityId=${entityId}&year=${year}`}
                className="font-medium text-ink hover:text-primary hover:underline"
              >
                {row.employee.displayName}
              </Link>
              <span className="mt-0.5 block text-caption text-ink-muted">{row.employee.employeeCode}</span>
            </Td>
            {data.types.map((t) => (
              <Td
                key={t.id}
                className={`text-right font-mono tabular-nums ${row.balances[t.id] < 0 ? 'text-danger-text' : 'text-ink'}`}
              >
                {days(row.balances[t.id])}
              </Td>
            ))}
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}
