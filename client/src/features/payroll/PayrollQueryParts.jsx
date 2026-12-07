import { useCallback, useState } from 'react';
import { MessageCircleQuestion, Send } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { fetchMyQueries, raiseQuery } from './payrollApi.js';
import { QUERY_STATUS, QUERY_TYPES, monthLabel } from './payrollLabels.js';

/** "Ask payroll" about one of my published months or one item on it (row 139). */
export function AskPayrollButton({ month }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(null);
  return (
    <>
      <Button variant="secondary" icon={MessageCircleQuestion} onClick={() => setOpen(true)}>
        Ask payroll
      </Button>
      {done && <span className="text-small text-success-text">{done}</span>}
      {open && (
        <AskDialog
          month={month}
          onClose={() => setOpen(false)}
          onDone={(message) => {
            setOpen(false);
            setDone(message);
          }}
        />
      )}
    </>
  );
}

function AskDialog({ month, onClose, onDone }) {
  const [v, setV] = useState({ issueType: 'DEDUCTION', payrollLineId: '', description: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { message } = await raiseQuery({
        payrollEmployeeId: month.id,
        payrollLineId: v.payrollLineId ? Number(v.payrollLineId) : null,
        issueType: v.issueType,
        description: v.description,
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
      title={`Ask payroll about ${monthLabel(month.periodMonth)}`}
      description="Payroll answers here. If your pay must change, they correct it in a payroll month."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Send} onClick={save} loading={saving}>
            Send
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <SelectField label="About" value={v.issueType} onChange={set('issueType')} options={QUERY_TYPES} />
        <SelectField
          label="Item (optional)"
          value={v.payrollLineId}
          onChange={set('payrollLineId')}
          options={[
            { value: '', label: 'The whole month' },
            ...(month.lines ?? []).map((l) => ({ value: String(l.id), label: l.label })),
          ]}
        />
        <TextAreaField
          label="Your question"
          value={v.description}
          onChange={set('description')}
          error={errors.description}
          maxLength={2000}
          rows={4}
        />
      </div>
    </Dialog>
  );
}

/** My questions to payroll and their answers. */
export function MyQueriesPanel() {
  const load = useCallback((signal) => fetchMyQueries(signal), []);
  const { data: rows, error } = useApiData(load);
  return (
    <Panel title="My questions to payroll" icon={MessageCircleQuestion} bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {rows?.length === 0 && <EmptyState icon={MessageCircleQuestion} title="No questions yet" />}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Month</Th>
            <Th>Question</Th>
            <Th>Answer</Th>
            <Th>Status</Th>
          </TableHead>
          <TableBody>
            {rows.map((q) => (
              <Tr key={q.id}>
                <Td className="whitespace-nowrap text-ink">{q.periodMonth ? monthLabel(q.periodMonth) : '—'}</Td>
                <Td className="text-ink-muted">
                  {q.description}
                  <span className="block text-caption">{formatDateTime(q.createdAt)}</span>
                </Td>
                <Td className="text-ink-muted">{q.response ?? '—'}</Td>
                <Td>
                  <Badge tone={QUERY_STATUS[q.status].tone}>{QUERY_STATUS[q.status].label}</Badge>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
