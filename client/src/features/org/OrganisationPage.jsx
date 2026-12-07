import { useCallback, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { Building, Pencil, Plus, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { fetchEntityEmployees } from '../hrms/hrmsApi.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { createOrgMaster, listOrgMaster, updateOrgMaster } from './orgApi.js';
import { ORG_KINDS } from './orgLabels.js';

const yesNo = (v) => (v ? 'Yes' : 'No');

/** /hrms/organisation/:kind — organisation masters of the entity (rows 13–20, 22). */
export function OrganisationPage() {
  const { kind } = useParams();
  const config = ORG_KINDS.find((k) => k.kind === kind);
  useDocumentTitle(config ? config.title : 'Organisation');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [version, setVersion] = useState(0);
  const [flash, setFlash] = useState(null);
  if (!config) return <Navigate to="/hrms/organisation/locations" replace />;
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Organisation"
        title="Organisation"
        description="The building blocks used on employee records, attendance, leave and payroll. Records in use are switched off, never deleted."
        actions={config.perEntity && <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      <Tabs
        label="Organisation lists"
        items={ORG_KINDS.map((k) => ({ to: `/hrms/organisation/${k.kind}`, label: k.title }))}
        className="mb-4"
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {flash && (
        <Alert tone="success" className="mb-4">
          {flash}
        </Alert>
      )}
      {(!config.perEntity || entityId) && (
        <MasterList
          key={`${kind}-${entityId}-${version}`}
          config={config}
          entityId={config.perEntity ? entityId : null}
          canManage={hasPermission('org_masters.manage')}
          onSaved={(message) => {
            setFlash(message);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

function MasterList({ config, entityId, canManage, onSaved }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const load = useCallback(
    (signal) => listOrgMaster(config.kind, { entityId, status, q }, signal),
    [config.kind, entityId, status, q],
  );
  const { data: rows, error, loading } = useApiData(load);
  const loadDepartments = useCallback(
    (signal) =>
      config.needsDepartments ? listOrgMaster('departments', { entityId }, signal) : Promise.resolve({ data: [] }),
    [config.needsDepartments, entityId],
  );
  const { data: departments } = useApiData(loadDepartments);
  const [editing, setEditing] = useState(null);
  return (
    <Panel
      title={config.title}
      description={config.description}
      icon={Building}
      bodyClassName=""
      actions={
        canManage && (
          <Button icon={Plus} onClick={() => setEditing('new')}>
            New
          </Button>
        )
      }
    >
      <FilterBar>
        <SearchInput label="Search by code or name" value={q} onChange={setQ} />
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'ACTIVE', label: 'Active' },
            { value: 'INACTIVE', label: 'Inactive' },
            { value: '', label: 'All' },
          ]}
        />
      </FilterBar>
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows?.length === 0 && (
        <EmptyState icon={Building} title={`No ${config.title.toLowerCase()}`}>
          {config.empty}
        </EmptyState>
      )}
      {rows?.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>{config.nameLabel ?? 'Name'}</Th>
            {config.columns.map((col) => (
              <Th key={col.label}>{col.label}</Th>
            ))}
            <Th>Status</Th>
            {canManage && <Th>Edit</Th>}
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <span className="font-medium text-ink">{r.name ?? r.label}</span> <CodeChip>{r.code}</CodeChip>
                </Td>
                {config.columns.map((col) => (
                  <Td key={col.label} className="text-ink-muted">
                    {col.value(r, { yesNo }) ?? '—'}
                  </Td>
                ))}
                <Td>
                  <Badge tone={r.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {r.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                {canManage && (
                  <Td>
                    <Button
                      variant="ghost"
                      icon={Pencil}
                      iconOnly
                      label={`Edit ${r.name ?? r.label}`}
                      onClick={() => setEditing(r)}
                    />
                  </Td>
                )}
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <MasterDialog
          config={config}
          entityId={entityId}
          item={editing === 'new' ? null : editing}
          departments={(departments ?? []).filter((d) => d.status === 'ACTIVE')}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            onSaved(message);
          }}
        />
      )}
    </Panel>
  );
}

function MasterDialog({ config, entityId, item, departments, onClose, onSaved }) {
  const loadPeople = useCallback(
    (signal) =>
      config.kind === 'departments' ? fetchEntityEmployees(entityId, signal) : Promise.resolve({ data: [] }),
    [config.kind, entityId],
  );
  const { data: people } = useApiData(loadPeople);
  const initial = Object.fromEntries(
    config.fields.map((f) => [
      f.name,
      item ? (item[f.name] ?? (f.type === 'flag' ? false : '')) : (f.default ?? (f.type === 'flag' ? false : '')),
    ]),
  );
  const [v, setV] = useState({ ...initial, status: item?.status ?? 'ACTIVE' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setV((p) => ({ ...p, [field]: e.target.value }));
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = Object.fromEntries(
      config.fields.map((f) => {
        const value = v[f.name];
        if (f.type === 'flag') return [f.name, Boolean(value)];
        if (f.type === 'ref' || f.type === 'person')
          return [f.name, value === '' || value == null ? null : Number(value)];
        return [f.name, value];
      }),
    );
    try {
      const { message } = item
        ? await updateOrgMaster(config.kind, item.id, { ...body, status: v.status })
        : await createOrgMaster(config.kind, { ...body, ...(config.perEntity ? { entityId: Number(entityId) } : {}) });
      onSaved(message);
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
      title={item ? `Edit ${item.name ?? item.label}` : `New ${config.singular}`}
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
          {config.fields
            .filter((f) => f.type !== 'flag')
            .map((f) => {
              if (f.type === 'ref') {
                const options = departments.filter((d) => !item || d.id !== item.id);
                return (
                  <SelectField
                    key={f.name}
                    label={f.label}
                    value={v[f.name] == null ? '' : String(v[f.name])}
                    onChange={set(f.name)}
                    options={[
                      { value: '', label: 'None' },
                      ...options.map((d) => ({ value: String(d.id), label: `${d.name} (${d.code})` })),
                    ]}
                    error={errors[f.name]}
                  />
                );
              }
              if (f.type === 'person') {
                return (
                  <SearchSelect
                    key={f.name}
                    label={f.label}
                    value={v[f.name] == null ? '' : String(v[f.name])}
                    onChange={(value) => setV((p) => ({ ...p, [f.name]: value }))}
                    groups={[
                      {
                        options: (people ?? []).map((p) => ({
                          value: String(p.id),
                          label: p.displayName,
                          description: p.employeeCode,
                        })),
                      },
                    ]}
                    placeholder="Nobody"
                    error={errors[f.name]}
                  />
                );
              }
              return (
                <TextField
                  key={f.name}
                  label={f.label}
                  value={v[f.name] ?? ''}
                  onChange={set(f.name)}
                  error={errors[f.name]}
                  maxLength={f.max ?? 100}
                  hint={f.hint}
                  disabled={f.name === 'code' && item?.isSystem}
                />
              );
            })}
          {item && (
            <SelectField
              label="Status"
              value={v.status}
              onChange={set('status')}
              options={[
                { value: 'ACTIVE', label: 'Active' },
                { value: 'INACTIVE', label: 'Inactive' },
              ]}
              error={errors.status}
            />
          )}
        </FormGrid>
        {config.fields
          .filter((f) => f.type === 'flag')
          .map((f) => (
            <Checkbox
              key={f.name}
              label={f.label}
              checked={Boolean(v[f.name])}
              onChange={(checked) => setV((p) => ({ ...p, [f.name]: checked }))}
            />
          ))}
      </div>
    </Dialog>
  );
}
