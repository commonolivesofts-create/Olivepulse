import { useCallback, useState } from 'react';
import { BriefcaseBusiness, HeartHandshake, Plus, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { addEmploymentRecord, fetchHrProfile, listOrgMaster, savePersonalProfile } from './orgApi.js';
import { CHANGE_LABELS, PERSONAL_FIELDS } from './orgLabels.js';

const show = (v) => v ?? <span className="text-ink-muted">—</span>;

/**
 * The HR profile of an employee (Stage 11B): private personal details and the dated employment record per entity.
 * HR sees it on the employee page; everyone sees their own on My profile.
 */
export function EmployeeHrProfile({ employeeId, className = '' }) {
  const load = useCallback((signal) => fetchHrProfile(employeeId, signal), [employeeId]);
  const { data, error, loading, reload } = useApiData(load);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  const done = (message) => {
    setDialog(null);
    setFlash(message);
    reload();
  };
  if (error?.status === 404) return null;
  return (
    <div className={`grid grid-cols-1 gap-4 lg:grid-cols-2 ${className}`}>
      {flash && (
        <Alert tone="success" className="lg:col-span-2">
          {flash}
        </Alert>
      )}
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner className="p-4" />}
      {data && (
        <>
          <Panel
            title="Personal details"
            description="Private: only HR and the person see these."
            icon={HeartHandshake}
            actions={
              data.canEdit && (
                <Button variant="secondary" icon={Save} onClick={() => setDialog({ kind: 'personal' })}>
                  Edit
                </Button>
              )
            }
          >
            <DetailList
              items={PERSONAL_FIELDS.map((f) => ({
                label: f.label,
                value: show(f.format ? f.format(data.personal[f.name]) : data.personal[f.name]),
              }))}
            />
          </Panel>
          <Panel
            title="Employment"
            description="Dated history per entity. A new record starts a new period; earlier ones are never changed."
            icon={BriefcaseBusiness}
            bodyClassName=""
            actions={
              data.view === 'HR' &&
              data.canEdit && (
                <Button icon={Plus} onClick={() => setDialog({ kind: 'record' })}>
                  New record
                </Button>
              )
            }
          >
            {data.employment.length === 0 && <p className="p-4 text-small text-ink-muted">No employment record yet.</p>}
            {data.employment.map((group) => (
              <div key={group.entity.id} className="border-b border-line p-3 last:border-b-0">
                <p className="mb-2 font-medium text-ink">{group.entity.name}</p>
                {group.current && (
                  <DetailList
                    items={[
                      { label: 'Status', value: group.current.employmentStatus?.name },
                      { label: 'Designation', value: show(group.current.designation?.name) },
                      { label: 'Department', value: show(group.current.department?.name) },
                      { label: 'Location', value: show(group.current.location?.name) },
                      { label: 'Employee type', value: show(group.current.employeeType?.name) },
                      { label: 'Grade', value: show(group.current.grade?.name) },
                      {
                        label: 'Probation ends',
                        value: show(group.current.probationEnd && formatDate(group.current.probationEnd)),
                      },
                      {
                        label: 'Notice period',
                        value: show(group.current.noticeDays != null ? `${group.current.noticeDays} days` : null),
                      },
                      {
                        label: 'Relieving date',
                        value: show(group.current.relievingDate && formatDate(group.current.relievingDate)),
                      },
                    ]}
                  />
                )}
                <Table stack>
                  <TableHead>
                    <Th>From</Th>
                    <Th>Change</Th>
                    <Th>Details</Th>
                    <Th>Reason</Th>
                  </TableHead>
                  <TableBody>
                    {group.history.map((r) => (
                      <Tr key={r.id}>
                        <Td className="whitespace-nowrap text-ink-muted">
                          {formatDate(r.effectiveFrom)}
                          {r.effectiveTo && (
                            <span className="block text-caption">until {formatDate(r.effectiveTo)}</span>
                          )}
                        </Td>
                        <Td>
                          <Badge tone={r.changeType === 'SEPARATION' ? 'danger' : 'info'}>
                            {CHANGE_LABELS[r.changeType]}
                          </Badge>
                        </Td>
                        <Td className="text-ink-muted">
                          {[r.designation?.name, r.department?.name, r.employmentStatus?.name]
                            .filter(Boolean)
                            .join(' · ')}
                        </Td>
                        <Td className="text-ink-muted">
                          {r.reason}
                          {r.createdBy && <span className="block text-caption">{r.createdBy}</span>}
                        </Td>
                      </Tr>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </Panel>
        </>
      )}
      {dialog?.kind === 'personal' && <PersonalDialog data={data} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === 'record' && <RecordDialog data={data} onClose={() => setDialog(null)} onDone={done} />}
    </div>
  );
}

function PersonalDialog({ data, onClose, onDone }) {
  const fields = PERSONAL_FIELDS.filter((f) => data.personal.editableFields.includes(f.name));
  const [v, setV] = useState(Object.fromEntries(fields.map((f) => [f.name, data.personal[f.name] ?? ''])));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const body = Object.fromEntries(Object.entries(v).map(([k, val]) => [k, val === '' ? null : val]));
      onDone((await savePersonalProfile(data.employee.id, body)).message);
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
      title="Personal details"
      description={
        data.view === 'SELF' ? 'You can change your contact and emergency details. HR changes the rest.' : undefined
      }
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
        <FormGrid>
          {fields.map((f) => (
            <TextField
              key={f.name}
              label={f.label}
              type={f.type ?? 'text'}
              value={v[f.name]}
              onChange={(e) => setV((p) => ({ ...p, [f.name]: e.target.value }))}
              error={errors[f.name]}
              maxLength={f.max}
            />
          ))}
        </FormGrid>
      </div>
    </Dialog>
  );
}

function useMaster(kind, entityId) {
  const load = useCallback(
    (signal) =>
      entityId || kind === 'employment-statuses'
        ? listOrgMaster(kind, { entityId, status: 'ACTIVE' }, signal)
        : Promise.resolve({ data: [] }),
    [kind, entityId],
  );
  return useApiData(load).data ?? [];
}

function RecordDialog({ data, onClose, onDone }) {
  const { context, entityId: activeEntity } = useActiveEntity();
  const entities = context?.entities ?? [];
  const [entityId, setEntityId] = useState(String(data.employment[0]?.entity.id ?? activeEntity ?? ''));
  const current = data.employment.find((g) => String(g.entity.id) === String(entityId))?.current;
  const masters = {
    locationId: useMaster('locations', entityId),
    departmentId: useMaster('departments', entityId),
    designationId: useMaster('designations', entityId),
    employeeTypeId: useMaster('employee-types', entityId),
    gradeId: useMaster('grades', entityId),
    costCenterId: useMaster('cost-centers', entityId),
  };
  const statuses = useMaster('employment-statuses', null);
  const [v, setV] = useState({
    changeType: current ? 'CHANGE' : 'JOINING',
    effectiveFrom: '',
    employmentStatusId: '',
    locationId: '',
    departmentId: '',
    designationId: '',
    employeeTypeId: '',
    gradeId: '',
    costCenterId: '',
    probationEnd: '',
    noticeDays: '',
    relievingDate: '',
    reason: '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = {
      entityId: Number(entityId),
      changeType: v.changeType,
      effectiveFrom: v.effectiveFrom,
      reason: v.reason,
    };
    for (const f of [...Object.keys(masters), 'employmentStatusId']) if (v[f]) body[f] = Number(v[f]);
    if (v.probationEnd) body.probationEnd = v.probationEnd;
    if (v.noticeDays !== '') body.noticeDays = Number(v.noticeDays);
    if (v.relievingDate) body.relievingDate = v.relievingDate;
    try {
      const result = await addEmploymentRecord(data.employee.id, body);
      const extra = result.data.applied?.problem ? ` Not yet inactive: ${result.data.applied.problem}` : '';
      onDone(`${result.message}${extra}`);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.message);
      setSaving(false);
    }
  };
  const keep = current ? 'Unchanged' : 'None';
  const options = (list) => [
    { value: '', label: keep },
    ...list.map((r) => ({ value: String(r.id), label: `${r.name} (${r.code})` })),
  ];
  return (
    <Dialog
      open
      onClose={onClose}
      title={`New employment record for ${data.employee.displayName}`}
      description="Fields left on “Unchanged” keep their current value. A status such as Relieved makes the person inactive from the relieving date."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={save} loading={saving}>
            Add record
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <SelectField
            label="Entity"
            value={entityId}
            onChange={(e) => setEntityId(e.target.value)}
            options={entities.map((e) => ({ value: String(e.id), label: e.name }))}
            error={errors.entityId}
          />
          <SelectField
            label="Change"
            value={v.changeType}
            onChange={set('changeType')}
            options={Object.entries(CHANGE_LABELS)
              .filter(([k]) => (current ? k !== 'JOINING' : k === 'JOINING'))
              .map(([value, label]) => ({ value, label }))}
            error={errors.changeType}
          />
          <TextField
            label="From"
            type="date"
            value={v.effectiveFrom}
            onChange={set('effectiveFrom')}
            error={errors.effectiveFrom}
          />
          <SelectField
            label="Employment status"
            value={v.employmentStatusId}
            onChange={set('employmentStatusId')}
            options={[
              { value: '', label: current ? 'Unchanged' : 'Choose' },
              ...statuses.map((s) => ({ value: String(s.id), label: s.label })),
            ]}
            error={errors.employmentStatusId}
          />
          <SelectField
            label="Designation"
            value={v.designationId}
            onChange={set('designationId')}
            options={options(masters.designationId)}
            error={errors.designationId}
          />
          <SelectField
            label="Department"
            value={v.departmentId}
            onChange={set('departmentId')}
            options={options(masters.departmentId)}
            error={errors.departmentId}
          />
          <SelectField
            label="Location"
            value={v.locationId}
            onChange={set('locationId')}
            options={options(masters.locationId)}
            error={errors.locationId}
          />
          <SelectField
            label="Employee type"
            value={v.employeeTypeId}
            onChange={set('employeeTypeId')}
            options={options(masters.employeeTypeId)}
            error={errors.employeeTypeId}
          />
          <SelectField
            label="Grade"
            value={v.gradeId}
            onChange={set('gradeId')}
            options={options(masters.gradeId)}
            error={errors.gradeId}
          />
          <SelectField
            label="Cost centre"
            value={v.costCenterId}
            onChange={set('costCenterId')}
            options={options(masters.costCenterId)}
            error={errors.costCenterId}
          />
          <TextField
            label="Probation ends (optional)"
            type="date"
            value={v.probationEnd}
            onChange={set('probationEnd')}
            error={errors.probationEnd}
          />
          <TextField
            label="Notice period, days (optional)"
            type="number"
            min={0}
            max={365}
            value={v.noticeDays}
            onChange={set('noticeDays')}
            error={errors.noticeDays}
          />
          <TextField
            label="Relieving date (when leaving)"
            type="date"
            value={v.relievingDate}
            onChange={set('relievingDate')}
            error={errors.relievingDate}
          />
        </FormGrid>
        <TextAreaField label="Reason" value={v.reason} onChange={set('reason')} error={errors.reason} maxLength={500} />
      </div>
    </Dialog>
  );
}
