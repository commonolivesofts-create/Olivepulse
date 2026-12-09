import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { ClipboardList, Timer } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { RequestTable } from './MyRequestsPage.jsx';
import { fetchOvertimeReport, listAllRequests } from './requestsApi.js';
import { REQUEST_STATUS } from './requestLabels.js';
import { PersonCell } from '../../components/ui/PersonCell.jsx';

const hours = (minutes) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;

/** /hrms/request-register — HR: all requests of people in scope, and approved overtime per month (12B, 12C). */
export function RequestRegisterPage() {
  useDocumentTitle('Request register');
  const [view, setView] = useState('requests');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Requests"
        title="Request register"
        description="Every request of the people you look after, and the approved overtime of a month (recorded, not paid)."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      <div className="mb-4">
        <Segmented
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: 'requests', label: 'Requests', icon: ClipboardList },
            { value: 'overtime', label: 'Overtime', icon: Timer },
          ]}
        />
      </div>
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && view === 'requests' && <AllRequests entityId={entityId} />}
      {entityId && view === 'overtime' && <Overtime entityId={entityId} />}
    </>
  );
}

function AllRequests({ entityId }) {
  const [status, setStatus] = useState('PENDING');
  const load = useCallback((signal) => listAllRequests({ entityId, status }, signal), [entityId, status]);
  const { data, error, loading } = useApiData(load);
  return (
    <>
      <FilterBar>
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: '', label: 'All' },
            ...Object.entries(REQUEST_STATUS).map(([value, s]) => ({ value, label: s.label })),
          ]}
        />
      </FilterBar>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && data.length === 0 && <EmptyState icon={ClipboardList} title="No requests" />}
      {data && data.length > 0 && <RequestTable rows={data} showEmployee />}
    </>
  );
}

function Overtime({ entityId }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const load = useCallback((signal) => fetchOvertimeReport({ entityId, month }, signal), [entityId, month]);
  const { data, error, loading } = useApiData(load);
  return (
    <>
      <FilterBar>
        <TextField label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </FilterBar>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && (
        <div className="mb-4">
          <StatGrid
            columns={2}
            items={[
              { label: 'People', value: data.people.length },
              { label: 'Approved overtime', value: hours(data.totalMinutes) },
            ]}
          />
        </div>
      )}
      {data && data.people.length === 0 && (
        <EmptyState icon={Timer} title="No approved overtime">
          Approved overtime requests of this month appear here.
        </EmptyState>
      )}
      {data && data.people.length > 0 && (
        <Table>
          <TableHead>
            <Th>Employee</Th>
            <Th>Total</Th>
            <Th>Days</Th>
          </TableHead>
          <TableBody>
            {data.people.map((p) => (
              <Tr key={p.employee.id}>
                <Td>
                  <PersonCell name={p.employee.displayName} sub={p.employee.employeeCode} />
                </Td>
                <Td className="font-mono">{hours(p.minutes)}</Td>
                <Td className="text-ink-muted">
                  {p.days.map((d, i) => (
                    <span key={d.requestId}>
                      {i > 0 && ', '}
                      <Link to={`/hrms/requests/${d.requestId}`} className="text-primary hover:underline">
                        {formatDate(d.date)}
                      </Link>{' '}
                      ({d.minutes} min)
                    </span>
                  ))}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
