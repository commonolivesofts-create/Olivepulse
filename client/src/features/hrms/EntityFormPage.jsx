import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ImageUp, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { FinancialYearPanel, StatutoryPanel } from '../org/EntityProfilePanels.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { createEntity, entityLogoUrl, fetchEntity, updateEntity, uploadEntityLogo } from './hrmsApi.js';
import { ENTITY_STATUSES, ENTITY_TYPES } from './hrmsLabels.js';

const ZONES = (() => {
  const list = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set(['Asia/Kolkata', 'UTC', ...list])].map((zone) => ({
    value: zone,
    label: zone.replaceAll('_', ' '),
  }));
})();

const EMPTY = {
  code: '',
  name: '',
  entityType: 'COMPANY',
  timezone: 'Asia/Kolkata',
  address: '',
  email: '',
  phone: '',
  status: 'ACTIVE',
};

export function NewEntityPage() {
  useDocumentTitle('New entity');
  return (
    <>
      <BackLink to="/hrms/entities">Entities</BackLink>
      <EntityForm mode="create" initial={EMPTY} />
    </>
  );
}

export function EditEntityPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchEntity(id, signal), [id]);
  const { data: entity, error, loading } = useApiData(load);
  const { hasPermission } = useAuth();
  useDocumentTitle(entity ? `Edit ${entity.name}` : 'Edit entity');

  return (
    <>
      <BackLink to="/hrms/entities">Entities</BackLink>
      {loading && !entity && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {entity && (
        <EntityForm
          mode="edit"
          entity={entity}
          initial={Object.fromEntries(Object.keys(EMPTY).map((key) => [key, entity[key] ?? '']))}
        />
      )}
      {entity && <LogoPanel entity={entity} />}
      {entity && hasPermission('entity_statutory.view') && (
        <StatutoryPanel entityId={entity.id} canEdit={hasPermission('entity_statutory.manage')} />
      )}
      {entity && <FinancialYearPanel entityId={entity.id} canEdit={hasPermission('entities.manage')} />}
    </>
  );
}

/** The logo printed on payslips (Stage 10F, row 163): PNG or JPEG, at most 1 MB. */
function LogoPanel({ entity }) {
  const { hasPermission } = useAuth();
  const [version, setVersion] = useState(entity.hasLogo ? String(Date.parse(entity.updatedAt) || 1) : '');
  const [file, setFile] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!file) return setError('Choose a picture.');
    setSaving(true);
    setError(null);
    try {
      await uploadEntityLogo(entity.id, file);
      setVersion(String(Date.now()));
      setFile(null);
    } catch (err) {
      setError(err.message);
    }
    setSaving(false);
    return undefined;
  };
  return (
    <Panel title="Logo" description="Printed at the top of the payslips of this entity.">
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error">{error}</Alert>}
        {version ? (
          <img
            src={entityLogoUrl(entity.id, version)}
            alt={`${entity.name} logo`}
            className="h-16 w-auto self-start rounded-lg border border-line bg-surface p-2"
          />
        ) : (
          <p className="text-small text-ink-muted">No logo yet.</p>
        )}
        {hasPermission('entities.manage') && (
          <div className="flex flex-wrap items-end gap-2">
            <TextField
              label="New logo (PNG or JPEG, at most 1 MB)"
              type="file"
              accept="image/png,image/jpeg"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <Button variant="secondary" icon={ImageUp} onClick={save} loading={saving}>
              Upload logo
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

/** Create/edit form of an entity (spreadsheet row 8). Save and Cancel sit in the page header, top right. */
function EntityForm({ mode, initial, entity }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));
  const formId = 'entity-form';

  const submit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = {};
    if (!values.name.trim()) errors.name = 'Enter a name.';
    if (!values.code.trim()) errors.code = 'Enter a code.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      if (mode === 'create') {
        await createEntity(values);
      } else {
        const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== initial[key]));
        if (Object.keys(changes).length > 0) await updateEntity(entity.id, changes);
      }
      navigate('/hrms/entities');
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
        title={mode === 'create' ? 'New entity' : `Edit ${entity.name}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/hrms/entities')}>
              Cancel
            </Button>
            <Button type="submit" form={formId} icon={Save} loading={saving}>
              {mode === 'create' ? 'Create' : 'Save'}
            </Button>
          </>
        }
      />
      <form id={formId} onSubmit={submit} noValidate className="op-form">
        {formError && <Alert tone="error">{formError}</Alert>}
        <Panel title="Entity">
          <FormGrid>
            <TextField
              label="Name"
              value={values.name}
              onChange={set('name')}
              error={fieldErrors.name}
              maxLength={150}
              className="col-span-full"
              autoFocus={mode === 'create'}
            />
            <TextField
              label="Code"
              value={values.code}
              onChange={set('code')}
              error={fieldErrors.code}
              maxLength={20}
              hint="Short and unique, e.g. OES. Saved in capitals."
            />
            <SelectField label="Type" value={values.entityType} onChange={set('entityType')} options={ENTITY_TYPES} />
            <SelectField
              label="Time zone"
              value={values.timezone}
              onChange={set('timezone')}
              options={ZONES}
              error={fieldErrors.timezone}
              hint="Attendance dates and shift times use this time zone."
            />
            {mode === 'edit' && (
              <SelectField
                label="Status"
                value={values.status}
                onChange={set('status')}
                options={ENTITY_STATUSES}
                error={fieldErrors.status}
                hint="Only possible when no employee is assigned to it any more."
              />
            )}
          </FormGrid>
        </Panel>
        <Panel title="Contact (optional)">
          <FormGrid>
            <TextField
              label="Address"
              value={values.address}
              onChange={set('address')}
              error={fieldErrors.address}
              maxLength={500}
              className="col-span-full"
            />
            <TextField
              label="Email"
              type="email"
              value={values.email}
              onChange={set('email')}
              error={fieldErrors.email}
              maxLength={254}
            />
            <TextField
              label="Phone"
              type="tel"
              value={values.phone}
              onChange={set('phone')}
              error={fieldErrors.phone}
              maxLength={30}
            />
          </FormGrid>
        </Panel>
      </form>
    </>
  );
}
