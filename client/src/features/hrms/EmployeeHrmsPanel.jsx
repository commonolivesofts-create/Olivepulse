import { useCallback, useState } from 'react';
import { Blocks, CalendarX, Plus, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { FieldError, TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import {
  addEntityAssignment,
  endEntityAssignment,
  fetchEmployeeHrms,
  listEntities,
  saveModuleAccess,
} from './hrmsApi.js';
import { localToday } from './hrmsLabels.js';

const loadEntities = (signal) => listEntities(signal);

/**
 * The HRMS part of an employee's page (spreadsheet rows 3 and 29): which modules they may use and the entities
 * they belong to. Shown to people with module_access.manage or entities.manage.
 */
export function EmployeeHrmsPanel({ employee, className = '' }) {
  const { hasPermission } = useAuth();
  const load = useCallback((signal) => fetchEmployeeHrms(employee.id, signal), [employee.id]);
  const { data, error, loading, setData } = useApiData(load);

  return (
    <Panel title="HRMS" description="Module access and entity assignments" icon={Blocks} className={className}>
      {loading && !data && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && (
        <div className="flex flex-col gap-6">
          <ModuleAccess
            data={data}
            employee={employee}
            canEdit={hasPermission('module_access.manage')}
            onSaved={setData}
          />
          <Assignments data={data} employee={employee} canEdit={hasPermission('entities.manage')} onSaved={setData} />
        </div>
      )}
    </Panel>
  );
}

function ModuleAccess({ data, employee, canEdit, onSaved }) {
  const [tasks, setTasks] = useState(data.modules.tasks);
  const [hrms, setHrms] = useState(data.modules.hrms);
  const [flash, setFlash] = useState(null);
  const [saving, setSaving] = useState(false);
  const locked = !canEdit || data.modules.fixed;
  // Product owner 2026-12-02: Task Operations is only for the company's own staff, never for school-only people.
  const fixedReason = data.modules.schoolOnly
    ? 'Task Operations is not used by people who work only for a school. They use HRMS only.'
    : 'Admins always have both modules.';
  const changed = tasks !== data.modules.tasks || hrms !== data.modules.hrms;

  const save = async () => {
    setSaving(true);
    setFlash(null);
    try {
      const { data: next, message } = await saveModuleAccess(employee.id, { tasksEnabled: tasks, hrmsEnabled: hrms });
      onSaved(next);
      setFlash({ tone: 'success', message });
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setSaving(false);
  };

  return (
    <section aria-labelledby="hrms-modules" className="flex flex-col gap-3">
      <h3 id="hrms-modules" className="font-heading font-semibold text-ink">
        Modules
      </h3>
      {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Checkbox
          label="Tasks (tasks, projects, daily updates)"
          checked={tasks}
          onChange={setTasks}
          locked={locked}
          lockedReason={data.modules.fixed ? fixedReason : undefined}
          changed={tasks !== data.modules.tasks}
        />
        <Checkbox
          label="HRMS"
          checked={hrms}
          onChange={setHrms}
          locked={locked}
          lockedReason={data.modules.fixed ? fixedReason : undefined}
          changed={hrms !== data.modules.hrms}
        />
      </div>
      {!tasks && !hrms && <FieldError>Keep at least one module on.</FieldError>}
      {data.modules.fixed && <p className="text-small text-ink-muted">{fixedReason}</p>}
      {!locked && !tasks && data.modules.tasks && (
        <p className="text-small text-ink-muted">
          Without Tasks this person is also exempted from daily updates. Turning Tasks on again later does not undo
          that; set the daily-update requirement again above.
        </p>
      )}
      {!locked && (
        <div>
          <Button icon={Save} onClick={save} loading={saving} disabled={!changed || (!tasks && !hrms)}>
            Save modules
          </Button>
        </div>
      )}
    </section>
  );
}

function Assignments({ data, employee, canEdit, onSaved }) {
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState(null);
  const [flash, setFlash] = useState(null);

  const saved = (next, message) => {
    onSaved(next);
    setFlash({ tone: 'success', message });
  };

  return (
    <section aria-labelledby="hrms-entities" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="hrms-entities" className="font-heading font-semibold text-ink">
          Entities
        </h3>
        {canEdit && !adding && (
          <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>
            Assign to entity
          </Button>
        )}
      </div>
      {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
      {data.assignments.length === 0 ? (
        <p className="text-ink-muted">Not assigned to any entity yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {data.assignments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 first:pt-0">
              <span className="min-w-0 flex-1 text-ink">
                {a.entity.name} <span className="font-mono text-small text-ink-muted">{a.entity.code}</span>
              </span>
              <span className="font-mono text-small text-ink-muted tabular-nums">
                {formatDate(a.effectiveFrom)} – {a.effectiveTo ? formatDate(a.effectiveTo) : 'open'}
              </span>
              {a.isPrimary && <Badge tone="primary">Primary</Badge>}
              <Badge tone={a.current ? 'success' : 'neutral'}>{a.current ? 'Current' : 'Not current'}</Badge>
              {canEdit && !a.effectiveTo && (
                <Button variant="ghost" icon={CalendarX} onClick={() => setEnding(a)}>
                  End
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AddAssignment
          employee={employee}
          hasPrimary={data.assignments.some((a) => a.isPrimary && !a.effectiveTo)}
          onCancel={() => setAdding(false)}
          onSaved={(next, message) => {
            setAdding(false);
            saved(next, message);
          }}
        />
      )}
      {ending && (
        <EndDialog
          assignment={ending}
          onClose={() => setEnding(null)}
          onSaved={(next, message) => {
            setEnding(null);
            saved(next, message);
          }}
        />
      )}
    </section>
  );
}

function AddAssignment({ employee, hasPrimary, onCancel, onSaved }) {
  const { data: entities, error } = useApiData(loadEntities);
  const [values, setValues] = useState({
    entityId: '',
    isPrimary: !hasPrimary,
    effectiveFrom: localToday(),
    effectiveTo: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));
  const options = (entities ?? [])
    .filter((e) => e.status === 'ACTIVE')
    .map((e) => ({ value: String(e.id), label: `${e.name} (${e.code})` }));

  const submit = async (event) => {
    event.preventDefault();
    if (!values.entityId) {
      setErrors({ entityId: 'Choose an entity.' });
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { data, message } = await addEntityAssignment(employee.id, {
        entityId: Number(values.entityId),
        isPrimary: values.isPrimary,
        effectiveFrom: values.effectiveFrom,
        effectiveTo: values.effectiveTo || null,
      });
      onSaved(data, message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-3 rounded-xl border border-glass-line bg-surface-alt/40 p-4"
    >
      {(formError || error) && <Alert tone="error">{formError ?? error.message}</Alert>}
      <FormGrid>
        <SelectField
          label="Entity"
          value={values.entityId}
          onChange={set('entityId')}
          options={options}
          placeholder="Choose an entity"
          error={errors.entityId}
        />
        <TextField
          label="From"
          type="date"
          value={values.effectiveFrom}
          onChange={set('effectiveFrom')}
          error={errors.effectiveFrom}
        />
        <TextField
          label="Until (optional)"
          type="date"
          value={values.effectiveTo}
          onChange={set('effectiveTo')}
          error={errors.effectiveTo}
          hint="Leave empty while the assignment lasts."
        />
      </FormGrid>
      <div>
        <Checkbox
          label="Primary entity (one at a time)"
          checked={values.isPrimary}
          onChange={(isPrimary) => setValues((prev) => ({ ...prev, isPrimary }))}
        />
        {errors.isPrimary && <FieldError>{errors.isPrimary}</FieldError>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" icon={Plus} loading={saving}>
          Assign
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function EndDialog({ assignment, onClose, onSaved }) {
  const [effectiveTo, setEffectiveTo] = useState(localToday());
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const { data, message } = await endEntityAssignment(assignment.id, effectiveTo);
      onSaved(data, message);
    } catch (err) {
      setError(err.fieldErrors?.effectiveTo ?? err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`End assignment to ${assignment.entity.name}`}
      description="The assignment is kept in the history; from the day after this date it no longer applies."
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
