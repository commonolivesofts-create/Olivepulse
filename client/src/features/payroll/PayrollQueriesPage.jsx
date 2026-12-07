import { useCallback, useState } from 'react';
import { MessageCircleQuestion, Reply, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { listAdjustments, listQueries, respondQuery } from './payrollApi.js';
import { QUERY_STATUS, QUERY_TYPES, monthLabel } from './payrollLabels.js';

/** /hrms/payroll/queries — employees' questions about their payroll (row 139). */
export function PayrollQueriesPage() {
  useDocumentTitle('Payroll queries');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Payroll"
        title="Payroll queries"
        description="Questions people asked about their published payroll. A change to someone's pay is made with an approved adjustment, which you can link to the answer."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone="success" className="mb-4">
          {flash}
        </Alert>
      )}
      {entityId && (
        <Queries
          key={`${entityId}-${version}`}
          entityId={entityId}
          onDone={(message) => {
            setFlash(message);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

function Queries({ entityId, onDone }) {
  const load = useCallback((signal) => listQueries(entityId, signal), [entityId]);
  const { data: rows, error, loading } = useApiData(load);
  const [answering, setAnswering] = useState(null);
  const typeLabel = (v) => QUERY_TYPES.find((t) => t.value === v)?.label ?? v;
  return (
    <Panel title="Questions" icon={MessageCircleQuestion} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows?.length === 0 && <EmptyState icon={MessageCircleQuestion} title="No questions" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Person</Th>
            <Th>Month</Th>
            <Th>Question</Th>
            <Th>Answer</Th>
            <Th>Status</Th>
            <Th>Answer</Th>
          </TableHead>
          <TableBody>
            {rows.map((q) => (
              <Tr key={q.id}>
                <Td>
                  <span className="font-medium text-ink">{q.employee.displayName}</span>{' '}
                  <CodeChip>{q.employee.employeeCode}</CodeChip>
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">{q.periodMonth ? monthLabel(q.periodMonth) : '—'}</Td>
                <Td className="text-ink-muted">
                  <span className="text-ink">{typeLabel(q.issueType)}</span>
                  <span className="block">{q.description}</span>
                  <span className="block text-caption">{formatDateTime(q.createdAt)}</span>
                </Td>
                <Td className="text-ink-muted">
                  {q.response ?? '—'}
                  {q.respondedBy && <span className="block text-caption">{q.respondedBy.displayName}</span>}
                </Td>
                <Td>
                  <Badge tone={QUERY_STATUS[q.status].tone}>{QUERY_STATUS[q.status].label}</Badge>
                </Td>
                <Td>
                  {!q.isSelf && ['OPEN', 'IN_REVIEW'].includes(q.status) && (
                    <Button variant="ghost" icon={Reply} iconOnly label="Answer" onClick={() => setAnswering(q)} />
                  )}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {answering && (
        <AnswerDialog
          entityId={entityId}
          query={answering}
          onClose={() => setAnswering(null)}
          onDone={(message) => {
            setAnswering(null);
            onDone(message);
          }}
        />
      )}
    </Panel>
  );
}

function AnswerDialog({ entityId, query, onClose, onDone }) {
  const load = useCallback((signal) => listAdjustments(entityId, null, signal), [entityId]);
  const { data: adjustments } = useApiData(load);
  const theirs = (adjustments ?? []).filter((a) => a.employee.id === query.employee.id);
  const [v, setV] = useState({ status: 'RESOLVED', response: query.response ?? '', adjustmentId: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await respondQuery(query.id, {
        status: v.status,
        response: v.response || null,
        adjustmentId: v.adjustmentId ? Number(v.adjustmentId) : null,
      });
      onDone(message);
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
      title={`Answer ${query.employee.displayName}`}
      description={query.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <SelectField
          label="Status"
          value={v.status}
          onChange={set('status')}
          options={[
            { value: 'IN_REVIEW', label: 'Being looked at' },
            { value: 'RESOLVED', label: 'Answered' },
            { value: 'REJECTED', label: 'Closed without change' },
          ]}
        />
        <TextAreaField
          label="Answer"
          value={v.response}
          onChange={set('response')}
          error={errors.response}
          maxLength={2000}
          rows={4}
        />
        <SelectField
          label="Correction made with (optional)"
          value={v.adjustmentId}
          onChange={set('adjustmentId')}
          options={[
            { value: '', label: 'No adjustment' },
            ...theirs.map((a) => ({
              value: String(a.id),
              label: `${a.adjustmentType.name} · ${a.periodMonth} · ${a.amount}`,
            })),
          ]}
          error={errors.adjustmentId}
          hint="Enter the adjustment first under Penalties, adjustments, loans."
        />
      </div>
    </Dialog>
  );
}
