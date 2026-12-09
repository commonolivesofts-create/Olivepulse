import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Check, Inbox, Users, X } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { decideSalary, listPendingSalaries, listSalaries } from './payrollApi.js';
import { changeLabel } from './payrollLabels.js';
import { PersonCell } from '../../components/ui/PersonCell.jsx';

/** /hrms/payroll/salaries — everyone's current salary and the changes waiting for approval (rows 142, 143). */
export function SalariesPage() {
  useDocumentTitle('Employee salaries');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  const saved = (message) => {
    setFlash({ tone: 'success', message });
    setVersion((v) => v + 1);
  };
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Employee salaries"
        description="Confidential. The salary of each person in the entity, revisions waiting for approval, and salaries on hold."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      {entityId && (
        <div className="op-page" key={`${entityId}-${version}`}>
          <Pending entityId={entityId} canApprove={hasPermission('salaries.approve')} onSaved={saved} />
          <People entityId={entityId} />
        </div>
      )}
    </>
  );
}

function Pending({ entityId, canApprove, onSaved }) {
  const load = useCallback((signal) => listPendingSalaries(entityId, signal), [entityId]);
  const { data: rows, error } = useApiData(load);
  const [deciding, setDeciding] = useState(null);
  if (!rows?.length && !error) return null;
  return (
    <Panel title="Waiting for approval" icon={Inbox} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Change</Th>
            <Th className="text-right">Now</Th>
            <Th className="text-right">New</Th>
            <Th>From</Th>
            <Th>Reason</Th>
            {canApprove && <Th>Decide</Th>}
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <PersonCell name={r.employee.displayName} sub={r.employee.employeeCode} />
                  <span className="mt-1 block text-caption text-ink-muted">
                    Proposed by {r.createdBy?.displayName ?? '—'}
                  </span>
                </Td>
                <Td className="text-ink-muted">
                  {changeLabel(r.changeType)} · {r.structure.code}
                </Td>
                <Td className="text-right font-mono tabular-nums text-ink-muted">{formatMoney(r.previousAmount)}</Td>
                <Td className="text-right font-mono tabular-nums">
                  {formatMoney(r.baseAmount)}
                  {r.changePercent != null && (
                    <span className="block text-caption text-ink-muted">
                      {r.changePercent > 0 ? '+' : ''}
                      {r.changePercent}%
                    </span>
                  )}
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">{formatDate(r.effectiveFrom)}</Td>
                <Td className="text-ink-muted">{r.reason}</Td>
                {canApprove && (
                  <Td>
                    {r.isSelf ? (
                      <span className="text-caption text-ink-muted">Your own salary: someone else decides</span>
                    ) : (
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          icon={Check}
                          iconOnly
                          label={`Approve for ${r.employee.displayName}`}
                          onClick={() => setDeciding({ row: r, decision: 'APPROVE' })}
                        />
                        <Button
                          variant="ghost"
                          icon={X}
                          iconOnly
                          label={`Reject for ${r.employee.displayName}`}
                          onClick={() => setDeciding({ row: r, decision: 'REJECT' })}
                        />
                      </div>
                    )}
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {deciding && (
        <DecisionDialog
          {...deciding}
          onClose={() => setDeciding(null)}
          onSaved={(message) => {
            setDeciding(null);
            onSaved(message);
          }}
        />
      )}
    </Panel>
  );
}

function DecisionDialog({ row, decision, onClose, onSaved }) {
  const [remark, setRemark] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const approve = decision === 'APPROVE';
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await decideSalary(row.id, { decision, remark: remark || null });
      onSaved(message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${approve ? 'Approve' : 'Reject'} the salary change for ${row.employee.displayName}`}
      description={`${formatMoney(row.baseAmount)} a month from ${formatDate(row.effectiveFrom)}.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={approve ? Check : X} variant={approve ? 'primary' : 'danger'} onClick={save} loading={saving}>
            {approve ? 'Approve' : 'Reject'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextAreaField
          label={approve ? 'Remark (optional)' : 'Reason for rejecting'}
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          error={errors.remark}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

function People({ entityId }) {
  const load = useCallback((signal) => listSalaries(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  return (
    <Panel title="People" icon={Users} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Users} title="Nobody in this entity">
          Assign people to the entity first (Employees → HRMS).
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th className="text-right">Monthly gross</Th>
            <Th>Structure</Th>
            <Th>Since</Th>
            <Th>Notes</Th>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.employee.id}>
                <Td>
                  <Link
                    to={`/hrms/payroll/salaries/${r.employee.id}?entityId=${entityId}`}
                    className="font-medium text-ink hover:text-primary"
                  >
                    {r.employee.displayName}
                  </Link>{' '}
                  <CodeChip>{r.employee.employeeCode}</CodeChip>
                </Td>
                <Td className="text-right font-mono tabular-nums">
                  {r.current ? formatMoney(r.current.baseAmount) : <span className="text-ink-muted">No salary</span>}
                </Td>
                <Td className="text-ink-muted">{r.current?.structure.code ?? '—'}</Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {r.current ? formatDate(r.current.effectiveFrom) : '—'}
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {r.pendingCount > 0 && <Badge tone="warning">Waiting for approval</Badge>}
                    {r.upcoming && (
                      <Badge tone="info">
                        {formatMoney(r.upcoming.baseAmount)} from {formatDate(r.upcoming.effectiveFrom)}
                      </Badge>
                    )}
                    {r.onHold && <Badge tone="danger">On hold</Badge>}
                    {!r.profileComplete && <Badge tone="neutral">Payroll profile incomplete</Badge>}
                  </div>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
