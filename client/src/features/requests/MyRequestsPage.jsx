import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { Inbox, Plus, Send } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { Link } from 'react-router';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { fetchRequestFormOptions, listMyRequests, submitHrRequest } from './requestsApi.js';
import { REQUEST_STATUS, describeDetails, period, requestLink } from './requestLabels.js';

/** /hrms/requests — my requests (leave included) and a new request (rows 122, 135). */
export function MyRequestsPage() {
  useDocumentTitle('My requests');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const load = useCallback((signal) => listMyRequests({ status }, signal), [status]);
  const { data, error, loading } = useApiData(load);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Requests"
        title="My requests"
        description="Attendance corrections, shift changes, overtime, compensatory off and other HR requests, with your leave. Approved attendance is never changed by you directly."
        actions={
          <Button variant="ink" icon={Plus} onClick={() => setCreating(true)}>
            New request
          </Button>
        }
      />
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
      {data && data.length === 0 && (
        <EmptyState icon={Inbox} title="No requests yet">
          Use “New request” to ask for a correction, a shift change, overtime or compensatory off.
        </EmptyState>
      )}
      {data && data.length > 0 && <RequestTable rows={data} />}
      {creating && <NewRequestDialog onClose={() => setCreating(false)} />}
    </>
  );
}

/** The combined list of requests (used by My requests and My approvals). */
export function RequestTable({ rows, showEmployee = false, selected, onToggle }) {
  const key = (r) => `${r.source}-${r.id}`;
  return (
    <Table>
      <TableHead>
        {onToggle && (
          <Th>
            <span className="sr-only">Select</span>
          </Th>
        )}
        <Th>Request</Th>
        {showEmployee && <Th>Employee</Th>}
        <Th>Type</Th>
        <Th>Dates</Th>
        <Th>Details</Th>
        <Th>Status</Th>
      </TableHead>
      <TableBody>
        {rows.map((r) => (
          <Tr key={key(r)}>
            {onToggle && (
              <Td>
                <Checkbox
                  checked={selected.has(key(r))}
                  onChange={() => onToggle(r)}
                  label={`Select ${r.requestNo}`}
                  hideLabel
                />
              </Td>
            )}
            <Td>
              <Link to={requestLink(r)} className="font-mono text-primary hover:underline">
                {r.requestNo}
              </Link>
            </Td>
            {showEmployee && (
              <Td>
                {r.employee?.displayName}
                {r.onBehalfOf && <span className="block text-caption text-ink-muted">You decide as a delegate</span>}
              </Td>
            )}
            <Td>
              {r.type.name}
              {r.entity && (
                <span className="ml-1">
                  <CodeChip>{r.entity.code}</CodeChip>
                </span>
              )}
            </Td>
            <Td className="whitespace-nowrap text-ink-muted">{period(r)}</Td>
            <Td className="text-ink-muted">{describeDetails(r.type.kind, r.details)}</Td>
            <Td>
              <Badge tone={REQUEST_STATUS[r.status]?.tone ?? 'neutral'}>
                {REQUEST_STATUS[r.status]?.label ?? r.status}
              </Badge>
            </Td>
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}

function NewRequestDialog({ onClose }) {
  const navigate = useNavigate();
  const { context, entityId: activeEntity } = useActiveEntity();
  const entities = context?.entities ?? [];
  const [entityId, setEntityId] = useState(activeEntity ? String(activeEntity) : '');
  const chosenEntity = entityId || (entities[0] ? String(entities[0].id) : '');
  const load = useCallback(
    (signal) => (chosenEntity ? fetchRequestFormOptions(chosenEntity, signal) : Promise.resolve({ data: null })),
    [chosenEntity],
  );
  const options = useApiData(load).data;
  const [typeId, setTypeId] = useState('');
  const type = options?.types.find((t) => String(t.id) === typeId) ?? options?.types[0];
  const [v, setV] = useState({
    fromDate: '',
    toDate: '',
    inTime: '',
    outTime: '',
    outNextDay: false,
    shiftId: '',
    minutes: '',
    days: '1',
    reason: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const kind = type?.kind;
  const singleDay = ['REGULARIZATION', 'OVERTIME', 'COMP_OFF'].includes(kind);

  const details = () => {
    if (kind === 'REGULARIZATION')
      return { inTime: v.inTime || null, outTime: v.outTime || null, outNextDay: v.outNextDay };
    if (kind === 'SHIFT_CHANGE') return { shiftId: Number(v.shiftId) || undefined };
    if (kind === 'OVERTIME') return { minutes: Number(v.minutes) || undefined };
    if (kind === 'COMP_OFF') return { days: Number(v.days) };
    return {};
  };
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const result = await submitHrRequest({
        requestTypeId: type?.id,
        entityId: Number(chosenEntity),
        fromDate: v.fromDate,
        toDate: singleDay || !v.toDate ? undefined : v.toDate,
        details: details(),
        reason: v.reason,
      });
      navigate(`/hrms/requests/${result.data.id}`, { state: { flash: result.message } });
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  const dateLabel = { REGULARIZATION: 'Day to correct', OVERTIME: 'Day of the overtime', COMP_OFF: 'Day you worked' }[
    kind
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      title="New request"
      description={
        type?.needsAttachment ? 'This type of request needs an attachment: add it on the next page.' : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Send} onClick={save} loading={saving} disabled={!type}>
            Send for approval
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          {entities.length > 1 && (
            <SelectField
              label="Entity"
              value={chosenEntity}
              onChange={(e) => setEntityId(e.target.value)}
              options={entities.map((e) => ({ value: String(e.id), label: e.name }))}
              error={errors.entityId}
            />
          )}
          <SelectField
            label="Request"
            value={type ? String(type.id) : ''}
            onChange={(e) => setTypeId(e.target.value)}
            options={(options?.types ?? []).map((t) => ({ value: String(t.id), label: t.name }))}
            error={errors.requestTypeId}
          />
          <TextField
            label={dateLabel ?? 'From'}
            type="date"
            value={v.fromDate}
            onChange={set('fromDate')}
            error={errors.fromDate}
          />
          {!singleDay && (
            <TextField
              label="To (optional)"
              type="date"
              value={v.toDate}
              onChange={set('toDate')}
              error={errors.toDate}
            />
          )}
          {kind === 'REGULARIZATION' && (
            <>
              <TextField
                label="IN time"
                type="time"
                value={v.inTime}
                onChange={set('inTime')}
                error={errors['details.inTime']}
              />
              <TextField
                label="OUT time"
                type="time"
                value={v.outTime}
                onChange={set('outTime')}
                error={errors['details.outTime']}
              />
            </>
          )}
          {kind === 'SHIFT_CHANGE' && (
            <SelectField
              label="Shift"
              value={v.shiftId}
              onChange={set('shiftId')}
              options={[
                { value: '', label: 'Choose' },
                ...(options?.shifts ?? []).map((s) => ({
                  value: String(s.id),
                  label: `${s.name} (${s.startTime}–${s.endTime})`,
                })),
              ]}
              error={errors['details.shiftId']}
            />
          )}
          {kind === 'OVERTIME' && (
            <TextField
              label="Extra minutes"
              type="number"
              min={15}
              max={720}
              value={v.minutes}
              onChange={set('minutes')}
              error={errors['details.minutes']}
            />
          )}
          {kind === 'COMP_OFF' && (
            <SelectField
              label="Worked"
              value={v.days}
              onChange={set('days')}
              options={[
                { value: '1', label: 'A full day' },
                { value: '0.5', label: 'Half a day' },
              ]}
              error={errors['details.days']}
            />
          )}
        </FormGrid>
        {kind === 'REGULARIZATION' && (
          <Checkbox
            checked={v.outNextDay}
            onChange={(checked) => setV((p) => ({ ...p, outNextDay: checked }))}
            label="The OUT time is after midnight (next day)"
          />
        )}
        <TextAreaField
          label="Reason"
          value={v.reason}
          onChange={set('reason')}
          maxLength={1000}
          error={errors.reason}
        />
      </div>
    </Dialog>
  );
}
