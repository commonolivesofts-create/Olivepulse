import { useCallback } from 'react';
import { Link } from 'react-router';
import { ListChecks, Plus, Scale } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { listAttendanceStatuses, listPolicies } from './hrmsApi.js';
import { ATTENDANCE_STATUS, methodLabel } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

const loadStatuses = (signal) => listAttendanceStatuses(signal);
const PAY = { PAID: 'Paid', UNPAID: 'Unpaid', NONE: 'Not decided yet' };

/** /hrms/attendance-policies — how punches become attendance (spreadsheet rows 49–54, 57). */
export function PolicyListPage() {
  useDocumentTitle('Attendance policies');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canManage = hasPermission('attendance_policies.manage');

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Attendance policies"
        description="How punches become a day's result: reading method, breaks, thresholds and grace. A personal policy wins over the entity policy."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {canManage && entityId && (
              <LinkButton to={`/hrms/attendance-policies/new?entityId=${entityId}`} variant="ink" icon={Plus}>
                New policy
              </LinkButton>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <div className="op-page">
          <Policies key={entityId} entityId={entityId} canManage={canManage} />
          <Statuses />
        </div>
      )}
    </>
  );
}

function Policies({ entityId, canManage }) {
  const load = useCallback((signal) => listPolicies(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);

  return (
    <Panel title="Policies" icon={Scale} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Scale} title="No attendance policy yet">
          Without a policy, attendance days wait for review. Create the entity policy first.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack busy={loading}>
          <TableHead>
            <Th>Policy</Th>
            <Th>Applies to</Th>
            <Th>Method</Th>
            <Th>Grace in / out</Th>
            <Th>Full / half day</Th>
            <Th>Valid</Th>
            <Th>Status</Th>
          </TableHead>
          <TableBody>
            {rows.map((p) => (
              <Tr key={p.id}>
                <Td>
                  {canManage ? (
                    <Link
                      to={`/hrms/attendance-policies/${p.id}/edit`}
                      className="font-medium text-ink hover:text-primary hover:underline"
                    >
                      {p.name}
                    </Link>
                  ) : (
                    <span className="font-medium text-ink">{p.name}</span>
                  )}
                </Td>
                <Td className="text-ink-muted">{p.employee ? p.employee.displayName : 'Everyone in the entity'}</Td>
                <Td className="text-ink-muted">{methodLabel(p.method)}</Td>
                <Td className="font-mono text-ink tabular-nums">
                  {p.graceInMinutes} / {p.graceOutMinutes} min
                </Td>
                <Td className="font-mono text-ink-muted tabular-nums">
                  {p.fullDayMinutes ?? 'shift'} / {p.halfDayMinutes ?? 'shift'}
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {formatDate(p.effectiveFrom)} – {p.effectiveTo ? formatDate(p.effectiveTo) : 'open'}
                </Td>
                <Td>
                  <Badge tone={p.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {p.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function Statuses() {
  const { data: rows } = useApiData(loadStatuses);
  if (!rows) return null;
  return (
    <Panel title="Attendance statuses" description="The results a day can have." icon={ListChecks} bodyClassName="">
      <Table minWidth="min-w-0">
        <TableHead>
          <Th>Status</Th>
          <Th>Code</Th>
          <Th>Pay</Th>
        </TableHead>
        <TableBody>
          {rows.map((s) => (
            <Tr key={s.code}>
              <Td>
                <Badge tone={ATTENDANCE_STATUS[s.code]?.tone ?? 'neutral'}>{s.label}</Badge>
              </Td>
              <Td className="font-mono text-ink-muted">{s.code}</Td>
              <Td className="text-ink-muted">{PAY[s.payCategory]}</Td>
            </Tr>
          ))}
        </TableBody>
      </Table>
      <p className="px-4 py-3 text-small text-ink-muted">
        A status alone never reduces pay: money rules come with payroll. Days that need review are never final.
      </p>
    </Panel>
  );
}
