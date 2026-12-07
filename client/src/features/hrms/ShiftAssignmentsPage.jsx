import { useCallback, useState } from 'react';
import { CalendarX, Eye, Save, UserPlus, Users, XCircle } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import {
  bulkAssignShift,
  cancelShiftAssignment,
  endShiftAssignment,
  fetchEntityEmployees,
  listShiftAssignments,
  listShifts,
} from './hrmsApi.js';
import { ASSIGNMENT_TYPES, localToday } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

const SHOW = [
  { value: 'current', label: 'Current and future' },
  { value: 'all', label: 'All' },
];

/** /hrms/shift-assignments — who works which shift, when (spreadsheet rows 41–43). */
export function ShiftAssignmentsPage() {
  useDocumentTitle('Shift assignments');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const canManage = hasPermission('shift_assignments.manage');
  const [assigning, setAssigning] = useState(false);
  const [version, setVersion] = useState(0);

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Shift assignments"
        description="A temporary shift wins over the regular one for its dates. People without a shift work the default shift."
        actions={
          <>
            <EntitySwitcher
              context={context}
              entityId={entityId}
              onChange={(id) => {
                setAssigning(false);
                setEntityId(id);
              }}
            />
            {canManage && entityId && !assigning && (
              <Button icon={UserPlus} onClick={() => setAssigning(true)}>
                Assign shift
              </Button>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {context && !entityId && <Alert tone="info">You are not assigned to an entity yet.</Alert>}
      {entityId && (
        <div className="op-page">
          {assigning && (
            <AssignPanel
              key={entityId}
              entityId={entityId}
              onClose={() => setAssigning(false)}
              onSaved={() => setVersion((v) => v + 1)}
            />
          )}
          <AssignmentList key={`${entityId}-${version}`} entityId={entityId} canManage={canManage} />
        </div>
      )}
    </>
  );
}

function AssignPanel({ entityId, onClose, onSaved }) {
  const loadShifts = useCallback((signal) => listShifts(entityId, signal), [entityId]);
  const loadPeople = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: shifts } = useApiData(loadShifts);
  const { data: people, error: peopleError } = useApiData(loadPeople);
  const [values, setValues] = useState({
    shiftId: '',
    assignmentType: 'REGULAR',
    effectiveFrom: localToday(),
    effectiveTo: '',
    reason: '',
    employeeIds: [],
  });
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);
  const set = (field) => (event) => {
    setResult(null);
    setValues((prev) => ({ ...prev, [field]: event.target.value }));
  };
  const temporary = values.assignmentType === 'TEMPORARY';

  const run = async (preview) => {
    const errs = {};
    if (!values.shiftId) errs.shiftId = 'Choose a shift.';
    if (values.employeeIds.length === 0) errs.employeeIds = 'Choose at least one person.';
    if (temporary && !values.effectiveTo) errs.effectiveTo = 'A temporary shift needs an end date.';
    if (temporary && !values.reason.trim()) errs.reason = 'Give the reason.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(preview ? 'preview' : 'save');
    setFlash(null);
    try {
      const { data, message } = await bulkAssignShift({
        entityId: Number(entityId),
        shiftId: Number(values.shiftId),
        assignmentType: values.assignmentType,
        effectiveFrom: values.effectiveFrom,
        effectiveTo: values.effectiveTo || null,
        reason: values.reason || null,
        employeeIds: values.employeeIds.map(Number),
        preview,
      });
      setResult(data);
      if (!preview) {
        setFlash({ tone: data.totals.saved > 0 ? 'success' : 'warning', message });
        onSaved();
      }
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  const shiftOptions = (shifts ?? [])
    .filter((s) => s.status === 'ACTIVE')
    .map((s) => ({ value: String(s.id), label: `${s.name} (${s.code}) ${s.startTime}–${s.endTime}` }));
  const okCount = result?.preview ? result.totals.ok : 0;

  return (
    <Panel
      title="Assign shift"
      description="One person or many. Preview first: nothing is saved until you press Save."
      icon={Users}
      actions={
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        {(flash || peopleError) && <Alert tone={flash?.tone ?? 'error'}>{flash?.message ?? peopleError.message}</Alert>}
        <FormGrid>
          <SelectField
            label="Shift"
            value={values.shiftId}
            onChange={set('shiftId')}
            options={shiftOptions}
            placeholder="Choose a shift"
            error={errors.shiftId}
          />
          <SelectField
            label="Type"
            value={values.assignmentType}
            onChange={set('assignmentType')}
            options={ASSIGNMENT_TYPES}
          />
          <TextField
            label="From"
            type="date"
            value={values.effectiveFrom}
            onChange={set('effectiveFrom')}
            error={errors.effectiveFrom}
          />
          <TextField
            label={temporary ? 'Until' : 'Until (optional)'}
            type="date"
            value={values.effectiveTo}
            onChange={set('effectiveTo')}
            error={errors.effectiveTo}
            hint={temporary ? undefined : 'Empty = until changed. A new regular shift ends the previous one.'}
          />
          <TextField
            label={temporary ? 'Reason' : 'Reason (optional)'}
            value={values.reason}
            onChange={set('reason')}
            error={errors.reason}
            maxLength={500}
            className="col-span-full"
          />
          <SearchSelect
            label="People"
            multiple
            value={values.employeeIds}
            onChange={(employeeIds) => {
              setResult(null);
              setValues((prev) => ({ ...prev, employeeIds }));
            }}
            groups={[
              {
                options: (people ?? []).map((p) => ({
                  value: String(p.id),
                  label: p.displayName,
                  description: p.employeeCode,
                })),
              },
            ]}
            placeholder="Search people of this entity…"
            hint="Only people assigned to this entity are listed."
            error={errors.employeeIds}
            className="col-span-full"
          />
        </FormGrid>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={Eye} onClick={() => run(true)} loading={busy === 'preview'}>
            Preview
          </Button>
          <Button
            icon={Save}
            onClick={() => run(false)}
            loading={busy === 'save'}
            disabled={!result?.preview || okCount === 0}
          >
            {okCount > 0 ? `Save for ${okCount}` : 'Save'}
          </Button>
        </div>
        {result && <BulkResults result={result} />}
      </div>
    </Panel>
  );
}

const STATUS_BADGE = {
  OK: { tone: 'success', label: 'Ready' },
  SAVED: { tone: 'success', label: 'Saved' },
  CONFLICT: { tone: 'warning', label: 'Conflict' },
  FAILED: { tone: 'danger', label: 'Failed' },
};

function BulkResults({ result }) {
  return (
    <Table stack minWidth="min-w-0">
      <TableHead>
        <Th>Person</Th>
        <Th>Result</Th>
        <Th>Details</Th>
      </TableHead>
      <TableBody>
        {result.results.map((r) => (
          <Tr key={r.employeeId}>
            <Td className="font-medium text-ink">{r.employee?.displayName ?? `#${r.employeeId}`}</Td>
            <Td>
              <Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].label}</Badge>
            </Td>
            <Td className="text-ink-muted">{r.message ?? '—'}</Td>
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}

function AssignmentList({ entityId, canManage }) {
  const [show, setShow] = useState('current');
  const load = useCallback(
    (signal) => listShiftAssignments({ entityId, current: show === 'current' ? 'true' : undefined }, signal),
    [entityId, show],
  );
  const { data: rows, error, loading, reload } = useApiData(load);
  const [ending, setEnding] = useState(null);
  const [flash, setFlash] = useState(null);
  const today = localToday();

  const cancel = async (row) => {
    setFlash(null);
    try {
      const { message } = await cancelShiftAssignment(row.id);
      setFlash({ tone: 'success', message });
      reload();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
  };

  return (
    <Panel bodyClassName="">
      <FilterBar>
        <Segmented label="Show" value={show} onChange={setShow} options={SHOW} />
      </FilterBar>
      {(flash || error) && (
        <Alert tone={flash?.tone ?? 'error'} className="m-3">
          {flash?.message ?? error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && (
        <EmptyState icon={Users} title="No shift assignments">
          Everyone in this entity works the default shift until a shift is assigned.
        </EmptyState>
      )}
      {rows && rows.length > 0 && (
        <Table stack busy={loading}>
          <TableHead>
            <Th>Person</Th>
            <Th>Shift</Th>
            <Th>Type</Th>
            <Th>From</Th>
            <Th>Until</Th>
            <Th>Reason</Th>
            {canManage && <Th>Actions</Th>}
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <Tr key={row.id}>
                <Td>
                  <span className="font-medium text-ink">{row.employee.displayName}</span>
                  <span className="mt-0.5 block text-caption text-ink-muted">{row.employee.employeeCode}</span>
                </Td>
                <Td>
                  <span className="text-ink">{row.shift.name}</span> <CodeChip>{row.shift.code}</CodeChip>
                </Td>
                <Td>
                  <Badge tone={row.assignmentType === 'TEMPORARY' ? 'info' : 'neutral'}>
                    {row.assignmentType === 'TEMPORARY' ? 'Temporary' : 'Regular'}
                  </Badge>
                </Td>
                <Td className="whitespace-nowrap text-ink-muted">{formatDate(row.effectiveFrom)}</Td>
                <Td className="whitespace-nowrap text-ink-muted">
                  {row.effectiveTo ? formatDate(row.effectiveTo) : 'Open'}
                </Td>
                <Td className="text-ink-muted">{row.reason ?? '—'}</Td>
                {canManage && (
                  <Td>
                    {row.effectiveFrom > today ? (
                      <Button variant="ghost" icon={XCircle} onClick={() => cancel(row)}>
                        Cancel
                      </Button>
                    ) : (
                      (!row.effectiveTo || row.effectiveTo >= today) && (
                        <Button variant="ghost" icon={CalendarX} onClick={() => setEnding(row)}>
                          End
                        </Button>
                      )
                    )}
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {ending && (
        <EndDialog
          row={ending}
          onClose={() => setEnding(null)}
          onSaved={(message) => {
            setEnding(null);
            setFlash({ tone: 'success', message });
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function EndDialog({ row, onClose, onSaved }) {
  const [effectiveTo, setEffectiveTo] = useState(localToday());
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const { message } = await endShiftAssignment(row.id, effectiveTo);
      onSaved(message);
    } catch (err) {
      setError(err.fieldErrors?.effectiveTo ?? err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`End ${row.shift.code} for ${row.employee.displayName}`}
      description="The assignment stays in the history. After this date the default or the next assigned shift applies."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={CalendarX} onClick={submit} loading={saving}>
            End assignment
          </Button>
        </>
      }
    >
      <TextField
        label="Last day"
        type="date"
        value={effectiveTo}
        onChange={(e) => setEffectiveTo(e.target.value)}
        error={error ?? undefined}
      />
    </Dialog>
  );
}
