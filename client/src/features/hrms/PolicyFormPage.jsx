import { useCallback, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { FlaskConical, Plus, Save, Trash2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { RangeField } from '../../components/ui/RangeField.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import {
  createPolicy,
  fetchEntityEmployees,
  fetchPolicy,
  listShifts,
  simulatePolicy,
  updatePolicy,
} from './hrmsApi.js';
import { ATTENDANCE_STATUS, BREAK_METHODS, POLICY_METHODS, formatMinutes, localToday } from './hrmsLabels.js';

const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];
const asText = (n) => (n == null ? '' : String(n));
const asNumber = (s) => (s === '' || s == null ? null : Number(s));

export function NewPolicyPage() {
  useDocumentTitle('New attendance policy');
  const [params] = useSearchParams();
  const entityId = params.get('entityId');
  return (
    <>
      <BackLink to="/hrms/attendance-policies">Attendance policies</BackLink>
      {!entityId ? (
        <Alert tone="error">Open this page from the Attendance policies list.</Alert>
      ) : (
        <PolicyForm
          mode="create"
          entityId={entityId}
          initial={{
            name: '',
            employeeId: '',
            method: 'FIRST_LAST',
            breakMethod: 'FIXED',
            fullDayMinutes: '',
            halfDayMinutes: '',
            maxBreakMinutes: '',
            graceInMinutes: '10',
            graceOutMinutes: '5',
            overnightWindowMinutes: '240',
            effectiveFrom: localToday(),
            effectiveTo: '',
            status: 'ACTIVE',
          }}
        />
      )}
    </>
  );
}

export function EditPolicyPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchPolicy(id, signal), [id]);
  const { data: policy, error, loading } = useApiData(load);
  useDocumentTitle(policy ? `Edit ${policy.name}` : 'Edit attendance policy');
  return (
    <>
      <BackLink to="/hrms/attendance-policies">Attendance policies</BackLink>
      {loading && !policy && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {policy && (
        <PolicyForm
          mode="edit"
          policy={policy}
          entityId={String(policy.entityId)}
          initial={{
            name: policy.name,
            employeeId: policy.employee ? String(policy.employee.id) : '',
            method: policy.method,
            breakMethod: policy.breakMethod,
            fullDayMinutes: asText(policy.fullDayMinutes),
            halfDayMinutes: asText(policy.halfDayMinutes),
            maxBreakMinutes: asText(policy.maxBreakMinutes),
            graceInMinutes: asText(policy.graceInMinutes),
            graceOutMinutes: asText(policy.graceOutMinutes),
            overnightWindowMinutes: asText(policy.overnightWindowMinutes),
            effectiveFrom: policy.effectiveFrom,
            effectiveTo: policy.effectiveTo ?? '',
            status: policy.status,
          }}
        />
      )}
    </>
  );
}

const rulesOf = (v) => ({
  method: v.method,
  breakMethod: v.method === 'FIRST_LAST' ? 'FIXED' : v.breakMethod,
  fullDayMinutes: asNumber(v.fullDayMinutes),
  halfDayMinutes: asNumber(v.halfDayMinutes),
  maxBreakMinutes: asNumber(v.maxBreakMinutes),
  graceInMinutes: asNumber(v.graceInMinutes) ?? 0,
  graceOutMinutes: asNumber(v.graceOutMinutes) ?? 0,
  overnightWindowMinutes: asNumber(v.overnightWindowMinutes) ?? 240,
});

/** Create/edit form of an attendance policy, with a live preview of the rules (row 58). */
function PolicyForm({ mode, entityId, policy, initial }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const loadPeople = useCallback((signal) => fetchEntityEmployees(entityId, signal), [entityId]);
  const { data: people } = useApiData(loadPeople);
  const formId = 'policy-form';
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setFormError(null);
    if (!values.name.trim()) {
      setFieldErrors({ name: 'Enter a name.' });
      return;
    }
    setFieldErrors({});
    const body = {
      name: values.name,
      ...rulesOf(values),
      effectiveFrom: values.effectiveFrom,
      effectiveTo: values.effectiveTo || null,
    };
    setSaving(true);
    try {
      if (mode === 'create') {
        await createPolicy({ ...body, entityId: Number(entityId), employeeId: asNumber(values.employeeId) });
      } else {
        await updatePolicy(policy.id, { ...body, status: values.status });
      }
      navigate('/hrms/attendance-policies');
    } catch (error) {
      if (error.details) setFieldErrors(error.fieldErrors);
      setFormError(error.message);
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title={mode === 'create' ? 'New attendance policy' : `Edit ${policy.name}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/hrms/attendance-policies')}>
              Cancel
            </Button>
            <Button type="submit" form={formId} icon={Save} loading={saving}>
              {mode === 'create' ? 'Create' : 'Save'}
            </Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,28rem)]">
        <form id={formId} onSubmit={submit} noValidate className="op-form">
          {formError && <Alert tone="error">{formError}</Alert>}
          {mode === 'edit' && (
            <Alert tone="info">
              Days already calculated keep the rules they used. To change the rules from a date, end this policy and add
              a new one from that date.
            </Alert>
          )}
          <Panel title="Policy">
            <FormGrid>
              <TextField
                label="Name"
                value={values.name}
                onChange={set('name')}
                error={fieldErrors.name}
                maxLength={100}
                autoFocus={mode === 'create'}
              />
              {mode === 'create' ? (
                <SearchSelect
                  label="For one person (optional)"
                  value={values.employeeId}
                  onChange={(employeeId) => setValues((prev) => ({ ...prev, employeeId }))}
                  groups={[
                    {
                      options: (people ?? []).map((p) => ({
                        value: String(p.id),
                        label: p.displayName,
                        description: p.employeeCode,
                      })),
                    },
                  ]}
                  placeholder="Everyone in the entity"
                  hint="Empty = the entity policy. A person's own policy wins over it."
                  error={fieldErrors.employeeId}
                />
              ) : (
                <TextField
                  label="Applies to"
                  value={policy.employee ? policy.employee.displayName : 'Everyone in the entity'}
                  disabled
                />
              )}
              <TextField
                label="Valid from"
                type="date"
                value={values.effectiveFrom}
                onChange={set('effectiveFrom')}
                error={fieldErrors.effectiveFrom}
              />
              <TextField
                label="Valid until (optional)"
                type="date"
                value={values.effectiveTo}
                onChange={set('effectiveTo')}
                error={fieldErrors.effectiveTo}
              />
              {mode === 'edit' && (
                <SelectField label="Status" value={values.status} onChange={set('status')} options={STATUSES} />
              )}
            </FormGrid>
          </Panel>
          <RulesPanel values={values} set={set} errors={fieldErrors} />
        </form>
        <TryPanel entityId={entityId} rules={rulesOf(values)} />
      </div>
    </>
  );
}

function RulesPanel({ values, set, errors }) {
  const firstLast = values.method === 'FIRST_LAST';
  return (
    <Panel title="Rules">
      <FormGrid>
        <SelectField
          label="Reading punches"
          value={values.method}
          onChange={set('method')}
          options={POLICY_METHODS}
          hint={firstLast ? 'The first punch is IN, the last is OUT.' : 'Each IN is paired with the next OUT.'}
        />
        <SelectField
          label="Breaks"
          value={firstLast ? 'FIXED' : values.breakMethod}
          onChange={set('breakMethod')}
          options={BREAK_METHODS}
          disabled={firstLast}
          error={errors.breakMethod}
          hint={firstLast ? 'First IN / last OUT always uses the shift break.' : undefined}
        />
        {!firstLast && values.breakMethod === 'ACTUAL' && (
          <TextField
            label="Longest allowed break (minutes, optional)"
            type="number"
            min={0}
            value={values.maxBreakMinutes}
            onChange={set('maxBreakMinutes')}
            error={errors.maxBreakMinutes}
            hint="Longer breaks are flagged for review."
          />
        )}
        <TextField
          label="Full day from (minutes)"
          type="number"
          min={0}
          value={values.fullDayMinutes}
          onChange={set('fullDayMinutes')}
          error={errors.fullDayMinutes}
          hint="Empty = the shift's minimum minutes."
        />
        <TextField
          label="Half day from (minutes)"
          type="number"
          min={0}
          value={values.halfDayMinutes}
          onChange={set('halfDayMinutes')}
          error={errors.halfDayMinutes}
          hint="Empty = half of the full day. Less is absent."
        />
        {/* Stage 21F: sliders like the mockup's grace period (the range grows to a saved value above 60). */}
        <RangeField
          label="Grace for late arrival"
          value={values.graceInMinutes}
          onChange={set('graceInMinutes')}
          error={errors.graceInMinutes}
          max={60}
          hint="Later than this, all late minutes count."
        />
        <RangeField
          label="Grace for early leaving"
          value={values.graceOutMinutes}
          onChange={set('graceOutMinutes')}
          error={errors.graceOutMinutes}
          max={60}
        />
        <TextField
          label="Punch window (minutes)"
          type="number"
          min={0}
          value={values.overnightWindowMinutes}
          onChange={set('overnightWindowMinutes')}
          error={errors.overnightWindowMinutes}
          hint="Punches this long before the start or after the end still belong to the day; further away is flagged."
        />
      </FormGrid>
    </Panel>
  );
}

const blankPunch = (time, type) => ({ time, type, nextDay: false });

/** "Try this policy": the real calculation on sample punches, with the rules as they are in the form (unsaved). */
function TryPanel({ entityId, rules }) {
  const loadShifts = useCallback((signal) => listShifts(entityId, signal), [entityId]);
  const { data: shifts } = useApiData(loadShifts);
  const [shiftId, setShiftId] = useState('');
  const [date, setDate] = useState(localToday());
  const [punches, setPunches] = useState([blankPunch('09:05', 'IN'), blankPunch('17:30', 'OUT')]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const chosenShift =
    shiftId || (shifts?.find((s) => s.isDefault)?.id ? String(shifts.find((s) => s.isDefault).id) : '');
  const setPunch = (i, changes) => setPunches((list) => list.map((p, n) => (n === i ? { ...p, ...changes } : p)));

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await simulatePolicy({
        entityId: Number(entityId),
        shiftId: Number(chosenShift),
        date,
        policy: rules,
        punches: punches.filter((p) => p.time),
      });
      setResult(data);
    } catch (err) {
      setError(err.message);
      setResult(null);
    }
    setBusy(false);
  };

  const status = result && ATTENDANCE_STATUS[result.result.statusCode];
  return (
    <Panel
      title="Try this policy"
      description="Nothing is saved. Uses the rules as they are in the form."
      icon={FlaskConical}
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error">{error}</Alert>}
        <SelectField
          label="Shift"
          value={chosenShift}
          onChange={(e) => setShiftId(e.target.value)}
          options={(shifts ?? []).map((s) => ({ value: String(s.id), label: `${s.code} ${s.startTime}–${s.endTime}` }))}
          placeholder="Choose a shift"
        />
        <TextField label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-ink">Punches</legend>
          {punches.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <TextField
                label={`Punch ${i + 1} time`}
                hideLabel
                type="time"
                value={p.time}
                onChange={(e) => setPunch(i, { time: e.target.value })}
              />
              <SelectField
                label={`Punch ${i + 1} type`}
                hideLabel
                value={p.type}
                onChange={(e) => setPunch(i, { type: e.target.value })}
                options={[
                  { value: 'IN', label: 'IN' },
                  { value: 'OUT', label: 'OUT' },
                  { value: 'UNKNOWN', label: 'Unknown' },
                ]}
              />
              <Checkbox label="Next day" checked={p.nextDay} onChange={(nextDay) => setPunch(i, { nextDay })} />
              <Button
                variant="ghost"
                icon={Trash2}
                iconOnly
                label={`Remove punch ${i + 1}`}
                onClick={() => setPunches((list) => list.filter((_, n) => n !== i))}
              />
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={Plus}
              onClick={() => setPunches((list) => [...list, blankPunch('', list.length % 2 ? 'OUT' : 'IN')])}
              disabled={punches.length >= 20}
            >
              Add punch
            </Button>
            <Button icon={FlaskConical} onClick={run} loading={busy} disabled={!chosenShift}>
              Calculate
            </Button>
          </div>
        </fieldset>
        {result && (
          <div className="flex flex-col gap-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={status?.tone ?? 'neutral'}>{status?.label ?? result.result.statusCode}</Badge>
              <span className="text-small text-ink-muted">Payable: {result.result.payableUnits} day</span>
            </div>
            {result.result.reviewReason && <Alert tone="warning">{result.result.reviewReason}</Alert>}
            <DetailList
              items={[
                {
                  label: 'Shift that day',
                  value: result.day.timing ? `${result.day.timing.start}–${result.day.timing.end}` : 'Not a workday',
                },
                { label: 'Worked', value: formatMinutes(result.result.workedMinutes) },
                { label: 'Break deducted', value: formatMinutes(result.result.breakMinutes) },
                { label: 'Expected', value: formatMinutes(result.result.expectedMinutes) },
                { label: 'Short', value: formatMinutes(result.result.shortMinutes) },
                {
                  label: 'Late (counts)',
                  value: `${result.result.lateMinutes} min (${result.result.lateApplicableMinutes})`,
                },
                {
                  label: 'Early (counts)',
                  value: `${result.result.earlyMinutes} min (${result.result.earlyApplicableMinutes})`,
                },
                {
                  label: 'Full / half day from',
                  value: `${formatMinutes(result.thresholds.full)} / ${formatMinutes(result.thresholds.half)}`,
                },
              ]}
            />
          </div>
        )}
      </div>
    </Panel>
  );
}
