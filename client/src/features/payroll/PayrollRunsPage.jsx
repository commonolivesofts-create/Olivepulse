import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { CalendarPlus, Calculator, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { createPayrollRun, listPayrollRuns } from './payrollApi.js';
import { RUN_STATUS, monthLabel, thisMonth } from './payrollLabels.js';

/** /hrms/payroll/runs — the payroll months of the entity (row 150). */
export function PayrollRunsPage() {
  useDocumentTitle('Payroll');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Payroll"
        description="One payroll per month. Salaries are calculated from the attendance results and the payroll rules; a draft can be recalculated as often as needed."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {hasPermission('payroll_runs.process') && entityId && (
              <Button variant="ink" icon={CalendarPlus} onClick={() => setCreating(true)}>
                New payroll month
              </Button>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && <RunsList key={entityId} entityId={entityId} />}
      {creating && (
        <CreateDialog
          entityId={entityId}
          onClose={() => setCreating(false)}
          onCreated={(run) => navigate(`/hrms/payroll/runs/${run.id}`)}
        />
      )}
    </>
  );
}

function RunsList({ entityId }) {
  const load = useCallback((signal) => listPayrollRuns(entityId, signal), [entityId]);
  const { data: runs, error, loading } = useApiData(load);
  return (
    <>
      {error && <Alert tone="error">{error.message}</Alert>}
      {
        <Panel title="Payroll months" icon={Calculator} bodyClassName="">
          {loading && !runs && <Spinner className="p-4" />}
          {runs && runs.length === 0 && (
            <EmptyState icon={Calculator} title="No payroll yet">
              Create the first payroll month. Set up Payroll rules (payroll month) and salaries first.
            </EmptyState>
          )}
          {runs && runs.length > 0 && (
            <Table stack>
              <TableHead>
                <Th>Month</Th>
                <Th>Dates</Th>
                <Th>Status</Th>
                <Th className="text-right">People</Th>
                <Th className="text-right">Net pay</Th>
                <Th>Last calculated</Th>
              </TableHead>
              <TableBody>
                {runs.map((r) => (
                  <Tr key={r.id}>
                    <Td>
                      <Link to={`/hrms/payroll/runs/${r.id}`} className="font-medium text-ink hover:text-primary">
                        {monthLabel(r.periodMonth)}
                      </Link>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-muted">
                      {formatDate(r.fromDate)} – {formatDate(r.toDate)}
                    </Td>
                    <Td>
                      <Badge tone={RUN_STATUS[r.status].tone}>{RUN_STATUS[r.status].label}</Badge>
                    </Td>
                    <Td className="text-right font-mono tabular-nums">{r.people}</Td>
                    <Td className="text-right font-mono tabular-nums">{formatMoney(r.netPay)}</Td>
                    <Td className="text-ink-muted">{r.calculatedAt ? formatDateTime(r.calculatedAt) : 'Not yet'}</Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      }
    </>
  );
}

function CreateDialog({ entityId, onClose, onCreated }) {
  const [month, setMonth] = useState(thisMonth());
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { data } = await createPayrollRun({ entityId: Number(entityId), periodMonth: month });
      onCreated(data);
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
      title="New payroll month"
      description="The dates come from the payroll setting of the entity."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Create
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField
          label="Month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          error={errors.periodMonth}
        />
      </div>
    </Dialog>
  );
}
