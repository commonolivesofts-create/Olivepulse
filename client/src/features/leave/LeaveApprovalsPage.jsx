import { useCallback, useState } from 'react';
import { ListFilter } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { ApprovalWorkspace } from '../requests/ApprovalWorkspace.jsx';
import { RequestTable } from './LeaveRequestParts.jsx';
import { listTeamLeaveRequests } from './leaveApi.js';

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'PENDING', label: 'Waiting for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'CANCELLED', label: 'Cancelled' },
];
const monthStart = () => `${new Date().toISOString().slice(0, 7)}-01`;
const monthEnd = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

/** /hrms/leave/approvals — requests waiting for me, and the team's requests (spreadsheet rows 118, 121). */
export function LeaveApprovalsPage() {
  useDocumentTitle('Leave approvals');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canDecide = hasPermission('leave_requests.approve') || hasPermission('leave_requests.approve_all');
  const canTeam = hasPermission('leave_requests.view_team') || hasPermission('leave_requests.approve_all');
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Leave approvals"
        description="Choose a request to see it and decide. Approved leave is taken from the balance."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <div className="flex flex-col gap-4">
          {/* Stage 21C: waiting requests in the master-detail workspace (leave only). */}
          {canDecide && <ApprovalWorkspace key={`w-${entityId}`} onlyKind="LEAVE" entityId={entityId} />}
          {canTeam && <Team key={`t-${entityId}`} entityId={entityId} />}
        </div>
      )}
    </>
  );
}

function Team({ entityId }) {
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(monthEnd());
  const load = useCallback(
    (signal) => listTeamLeaveRequests({ entityId, status, from, to }, signal),
    [entityId, status, from, to],
  );
  const { data: rows, error, loading } = useApiData(load);
  return (
    <Panel title="Team leave" icon={ListFilter} bodyClassName="">
      <FilterBar>
        <FilterSelect label="Status" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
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
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={ListFilter} title="No leave in this period" />}
      {rows && rows.length > 0 && <RequestTable rows={rows} showPerson />}
    </Panel>
  );
}
