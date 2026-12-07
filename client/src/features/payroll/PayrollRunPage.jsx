import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  ArrowLeftRight,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Lock,
  RefreshCw,
  RotateCcw,
  Users,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime, formatMoney } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import {
  approvePayrollRun,
  calculatePayrollRun,
  downloadPayrollRegister,
  fetchPayrollCompare,
  fetchPayrollReadiness,
  fetchPayrollRun,
  lockPayrollRun,
  reopenPayrollRun,
} from './payrollApi.js';
import { RUN_STATUS, monthLabel } from './payrollLabels.js';
import { PayslipsPanel } from './PayslipsPanel.jsx';
import { BankExportPanel, ReconciliationPanel } from './BankReconcilePanels.jsx';

/** /hrms/payroll/runs/:id — one payroll month: readiness, calculation and everyone's pay (rows 151–154, 161). */
export function PayrollRunPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchPayrollRun(id, signal), [id]);
  const { data, error, loading, reload } = useApiData(load);
  const [showReadiness, setShowReadiness] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [deciding, setDeciding] = useState(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(null);
  const [actionError, setActionError] = useState(null);
  useDocumentTitle(data ? `Payroll · ${monthLabel(data.run.periodMonth)}` : 'Payroll');
  const canProcess = hasPermission('payroll_runs.process') && data?.run.status === 'DRAFT';
  const canDecide = hasPermission('payroll_runs.approve');
  const status = data?.run.status;
  const download = async () => {
    setActionError(null);
    try {
      await downloadPayrollRegister(id);
    } catch (err) {
      setActionError(err.message);
    }
  };

  const calculate = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const { message } = await calculatePayrollRun(id);
      setFlash(message);
      reload();
    } catch (err) {
      setActionError(err.message);
    }
    setBusy(false);
  };

  return (
    <>
      <BackLink to="/hrms/payroll/runs">Payroll</BackLink>
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && (
        <>
          <PageHeader
            eyebrow={`HRMS · Payroll · ${data.entity.name}`}
            title={monthLabel(data.run.periodMonth)}
            description={`${formatDate(data.run.fromDate)} – ${formatDate(data.run.toDate)} · ${
              data.run.calculatedAt ? `calculated ${formatDateTime(data.run.calculatedAt)}` : 'not calculated yet'
            }`}
            actions={
              <>
                <Badge tone={RUN_STATUS[data.run.status].tone}>{RUN_STATUS[data.run.status].label}</Badge>
                <Button variant="secondary" icon={ClipboardCheck} onClick={() => setShowReadiness((v) => !v)}>
                  {showReadiness ? 'Hide readiness' : 'Readiness check'}
                </Button>
                <Button variant="secondary" icon={ArrowLeftRight} onClick={() => setShowCompare((v) => !v)}>
                  {showCompare ? 'Hide comparison' : 'Compare with last month'}
                </Button>
                {hasPermission('payroll_runs.export') && data.employees.length > 0 && (
                  <Button variant="secondary" icon={Download} onClick={download}>
                    Register (Excel)
                  </Button>
                )}
                {canProcess && (
                  <Button icon={data.run.calculatedAt ? RefreshCw : Calculator} onClick={calculate} loading={busy}>
                    {data.run.calculatedAt ? 'Recalculate' : 'Calculate'}
                  </Button>
                )}
                {canDecide && status === 'DRAFT' && data.run.calculatedAt && (
                  <Button icon={CheckCircle2} onClick={() => setDeciding('approve')}>
                    Approve
                  </Button>
                )}
                {canDecide && status === 'APPROVED' && (
                  <Button icon={Lock} onClick={() => setDeciding('lock')}>
                    Lock
                  </Button>
                )}
                {canDecide && status !== 'DRAFT' && (
                  <Button variant="secondary" icon={RotateCcw} onClick={() => setDeciding('reopen')}>
                    Reopen
                  </Button>
                )}
              </>
            }
          />
          {flash && (
            <Alert tone="success" className="mb-4">
              {flash}
            </Alert>
          )}
          {actionError && (
            <Alert tone="error" className="mb-4">
              {actionError}
            </Alert>
          )}
          <div className="op-page">
            {showReadiness && <Readiness runId={id} />}
            {showCompare && <Compare runId={id} />}
            {status !== 'DRAFT' && <PayslipsPanel key={`${id}-${data.run.rowVersion}`} runId={id} />}
            {status === 'LOCKED' && <BankExportPanel runId={id} />}
            {status !== 'DRAFT' && <ReconciliationPanel key={`r-${id}-${data.run.rowVersion}`} runId={id} />}
            {data.employees.length > 0 && (
              <StatGrid
                columns={4}
                items={[
                  { label: 'People', value: data.totals.people },
                  { label: 'Gross', value: formatMoney(data.totals.gross) },
                  { label: 'Net pay', value: formatMoney(data.totals.net) },
                  { label: 'With exceptions', value: data.totals.withExceptions, tone: 'warning' },
                ]}
              />
            )}
            <Panel title="People" icon={Users} bodyClassName="">
              {data.employees.length === 0 ? (
                <EmptyState icon={Calculator} title="Not calculated yet">
                  {canProcess
                    ? 'Run the readiness check, then Calculate. You can recalculate the draft as often as needed.'
                    : 'Nothing calculated yet.'}
                </EmptyState>
              ) : (
                <Table stack>
                  <TableHead>
                    <Th>Person</Th>
                    <Th className="text-right">Payable days</Th>
                    <Th className="text-right">Gross</Th>
                    <Th className="text-right">Deductions</Th>
                    <Th className="text-right">Net pay</Th>
                    <Th>Notes</Th>
                  </TableHead>
                  <TableBody>
                    {data.employees.map((e) => (
                      <Tr key={e.id}>
                        <Td>
                          <Link
                            to={`/hrms/payroll/runs/${id}/employees/${e.employee.id}`}
                            className="font-medium text-ink hover:text-primary"
                          >
                            {e.employee.displayName}
                          </Link>{' '}
                          <CodeChip>{e.employee.employeeCode}</CodeChip>
                        </Td>
                        <Td className="text-right font-mono tabular-nums">
                          {e.payableDays} / {e.periodDays}
                        </Td>
                        <Td className="text-right font-mono tabular-nums">{formatMoney(e.gross)}</Td>
                        <Td className="text-right font-mono tabular-nums">{formatMoney(e.totalDeductions)}</Td>
                        <Td className="text-right font-mono font-semibold tabular-nums">{formatMoney(e.netPay)}</Td>
                        <Td>
                          <ExceptionBadges exceptions={e.exceptions} />
                        </Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Panel>
          </div>
          {deciding && (
            <DecisionDialog
              kind={deciding}
              run={data.run}
              onClose={() => setDeciding(null)}
              onDone={(message) => {
                setDeciding(null);
                setFlash(message);
                reload();
              }}
            />
          )}
        </>
      )}
    </>
  );
}

const DECISIONS = {
  approve: {
    title: 'Approve this payroll',
    description:
      'Only possible when attendance is locked and nobody has an unresolved exception. After approval the payroll cannot be recalculated unless it is reopened.',
    label: 'Approve',
    icon: CheckCircle2,
  },
  lock: {
    title: 'Lock this payroll',
    description:
      'Final: the penalties, adjustments and loan instalments in it are marked as paid and never charged again.',
    label: 'Lock',
    icon: Lock,
  },
  reopen: {
    title: 'Reopen this payroll',
    description:
      'It becomes a draft again; recalculate and approve it again afterwards. The reason is kept in the audit log.',
    label: 'Reopen',
    icon: RotateCcw,
  },
};

function DecisionDialog({ kind, run, onClose, onDone }) {
  const d = DECISIONS[kind];
  const [text, setText] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [problems, setProblems] = useState([]);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    setProblems([]);
    try {
      const call =
        kind === 'approve'
          ? approvePayrollRun(run.id, { rowVersion: run.rowVersion, remark: text || null })
          : kind === 'lock'
            ? lockPayrollRun(run.id, { remark: text || null })
            : reopenPayrollRun(run.id, { reason: text });
      onDone((await call).message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.code === 'NOT_READY' ? 'This payroll cannot be approved yet:' : err.message);
      if (err.code === 'NOT_READY') setProblems(err.details?.map((x) => x.message) ?? []);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={d.title}
      description={d.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={d.icon} onClick={save} loading={saving}>
            {d.label}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && (
          <Alert tone="error">
            {formError}
            {problems.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        <TextAreaField
          label={kind === 'reopen' ? 'Reason' : 'Remark (optional)'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          error={errors.reason ?? errors.remark}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

function Compare({ runId }) {
  const load = useCallback((signal) => fetchPayrollCompare(runId, signal), [runId]);
  const { data, error, loading } = useApiData(load);
  return (
    <Panel
      title="Compared with last month"
      description={
        data?.previousMonth ? `Against ${monthLabel(data.previousMonth)}, biggest differences first.` : undefined
      }
      icon={ArrowLeftRight}
      bodyClassName=""
    >
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !data && <Spinner className="p-4" />}
      {data && !data.previousMonth && <EmptyState icon={ArrowLeftRight} title="No earlier payroll to compare with" />}
      {data?.previousMonth && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th className="text-right">Net last month</Th>
            <Th className="text-right">Net now</Th>
            <Th className="text-right">Difference</Th>
            <Th>Note</Th>
          </TableHead>
          <TableBody>
            {data.rows.map((r) => (
              <Tr key={r.employee.id}>
                <Td>
                  <span className="font-medium text-ink">{r.employee.displayName}</span>{' '}
                  <CodeChip>{r.employee.employeeCode}</CodeChip>
                </Td>
                <Td className="text-right font-mono tabular-nums text-ink-muted">{formatMoney(r.previousNet)}</Td>
                <Td className="text-right font-mono tabular-nums">{formatMoney(r.netPay)}</Td>
                <Td className="text-right font-mono tabular-nums">
                  {r.netDifference == null ? '—' : `${r.netDifference > 0 ? '+' : ''}${formatMoney(r.netDifference)}`}
                  {r.netChangePercent != null && (
                    <span className="block text-caption text-ink-muted">
                      {r.netChangePercent > 0 ? '+' : ''}
                      {r.netChangePercent}%
                    </span>
                  )}
                </Td>
                <Td className="text-ink-muted">{r.note ?? ''}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

export function ExceptionBadges({ exceptions }) {
  if (!exceptions.length) return <Badge tone="success">OK</Badge>;
  return (
    <div className="flex flex-wrap gap-1">
      {exceptions.map((x) => (
        <Badge key={x.code} tone={x.blocking ? 'danger' : 'warning'}>
          {x.message}
        </Badge>
      ))}
    </div>
  );
}

function Readiness({ runId }) {
  const load = useCallback((signal) => fetchPayrollReadiness(runId, signal), [runId]);
  const { data, error, loading } = useApiData(load);
  return (
    <Panel
      title="Readiness check"
      description="What must be fixed before this payroll can be approved. Nothing is saved by this check."
      icon={ClipboardCheck}
    >
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && (
        <div className="flex flex-col gap-3">
          {data.checks.map((c) => (
            <Alert key={`${c.code}-${c.month ?? ''}`} tone={c.blocking ? 'warning' : 'info'}>
              {c.message}
            </Alert>
          ))}
          <p className="text-small text-ink-muted">
            {data.summary.ready} of {data.summary.people} people ready · {data.summary.blocked} with something to fix
          </p>
          {data.people.some((p) => p.exceptions.length) && (
            <Table stack>
              <TableHead>
                <Th>Person</Th>
                <Th>To check</Th>
              </TableHead>
              <TableBody>
                {data.people
                  .filter((p) => p.exceptions.length)
                  .map((p) => (
                    <Tr key={p.employee.id}>
                      <Td>
                        <span className="font-medium text-ink">{p.employee.displayName}</span>{' '}
                        <CodeChip>{p.employee.employeeCode}</CodeChip>
                      </Td>
                      <Td>
                        <ul className="flex flex-col gap-1 text-small">
                          {p.exceptions.map((x) => (
                            <li key={x.code} className={x.blocking ? 'text-danger-text' : 'text-ink-muted'}>
                              {x.message}
                              {x.dates?.length > 0 && (
                                <span className="block font-mono text-caption text-ink-muted">
                                  {x.dates.slice(0, 10).join(', ')}
                                  {x.dates.length > 10 ? ' …' : ''}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </Td>
                    </Tr>
                  ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}
    </Panel>
  );
}
