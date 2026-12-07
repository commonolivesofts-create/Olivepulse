import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { FolderPlus, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { ManagerSelect } from '../employees/ManagerSelect.jsx';
import { PRIORITIES, PROJECT_STATUSES } from './projectLabels.js';
import { createProject, fetchNextProjectCode, fetchProject, updateProject } from './projectsApi.js';

const loadNextCode = (signal) => fetchNextProjectCode(signal);

export function NewProjectPage() {
  useDocumentTitle('New project');
  const { me } = useAuth();
  const { data, error, loading } = useApiData(loadNextCode);

  return (
    <>
      <BackLink to="/projects">Projects</BackLink>
      <PageHeader title="New project" description="You can add members after creating it." />
      {loading && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {data && (
        <ProjectForm
          mode="create"
          initial={{
            projectCode: data.nextProjectCode,
            name: '',
            description: '',
            status: 'PLANNED',
            priority: 'MEDIUM',
            plannedStartOn: '',
            dueOn: '',
            ownerEmployeeId: String(me.employee.id),
          }}
        />
      )}
    </>
  );
}

export function EditProjectPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchProject(id, signal), [id]);
  const { data: project, error, loading } = useApiData(load);
  useDocumentTitle(project ? `Edit ${project.name}` : 'Edit project');

  return (
    <>
      <BackLink to={`/projects/${id}`}>{project?.name ?? 'Project'}</BackLink>
      <PageHeader title="Edit project" />
      {loading && !project && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {project && !project.can.update && (
        <Alert tone="info">
          Only the owner or an Admin can edit this project{project.archived ? ', and it is archived' : ''}.
        </Alert>
      )}
      {project?.can.update && (
        <ProjectForm
          mode="edit"
          project={project}
          initial={{
            projectCode: project.projectCode,
            name: project.name,
            description: project.description ?? '',
            status: project.status,
            priority: project.priority,
            plannedStartOn: project.plannedStartOn ?? '',
            dueOn: project.dueOn ?? '',
            ownerEmployeeId: String(project.owner.id),
          }}
        />
      )}
    </>
  );
}

function validate(values) {
  const errors = {};
  if (!values.name.trim()) errors.name = 'Enter a project name.';
  if (!values.projectCode.trim()) errors.projectCode = 'Enter a project code.';
  if (values.plannedStartOn && values.dueOn && values.plannedStartOn > values.dueOn) {
    errors.dueOn = 'The due date cannot be before the planned start.';
  }
  return errors;
}

/** Shared create/edit form. Owner and code are Admin-only after creation (D-22, D-25). */
function ProjectForm({ mode, initial, project }) {
  const navigate = useNavigate();
  const { me } = useAuth();
  const isAdmin = me.role.code === 'ADMIN';
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const canEditCode = mode === 'create' || isAdmin;

  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = validate(values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const body = { ...values, ownerEmployeeId: Number(values.ownerEmployeeId) };
    setSaving(true);
    try {
      if (mode === 'create') {
        if (!isAdmin) delete body.ownerEmployeeId;
        const { data } = await createProject(body);
        navigate(`/projects/${data.id}`, { state: { flash: { tone: 'success', message: 'Project created.' } } });
      } else {
        const changes = {};
        for (const [field, value] of Object.entries(body)) {
          if (String(value) !== String(initial[field])) changes[field] = value;
        }
        if (!isAdmin) {
          delete changes.projectCode;
          delete changes.ownerEmployeeId;
        }
        if (Object.keys(changes).length > 0) await updateProject(project.id, changes);
        navigate(`/projects/${project.id}`, { state: { flash: { tone: 'success', message: 'Project saved.' } } });
      }
    } catch (error) {
      if (error.details) setFieldErrors(error.fieldErrors);
      setFormError(error.message);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="op-form">
      {formError && <Alert tone="error">{formError}</Alert>}

      <Panel title="Project">
        <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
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
            label="Project code"
            value={values.projectCode}
            onChange={set('projectCode')}
            error={fieldErrors.projectCode}
            disabled={!canEditCode}
            hint={mode === 'create' ? 'Suggested automatically; you can change it.' : undefined}
            maxLength={30}
          />
          {isAdmin ? (
            <ManagerSelect
              label="Owner"
              value={values.ownerEmployeeId}
              onChange={(value) => setValues((prev) => ({ ...prev, ownerEmployeeId: value }))}
              error={fieldErrors.ownerEmployeeId}
              hint="A Manager or Admin. The owner can edit the project and its members."
            />
          ) : (
            <TextField label="Owner" value={me.employee.displayName} disabled hint="You own the projects you create." />
          )}
          <TextAreaField
            label="Description (optional)"
            value={values.description}
            onChange={set('description')}
            error={fieldErrors.description}
            maxLength={5000}
            className="col-span-full"
          />
        </div>
      </Panel>

      <Panel title="Status and dates">
        <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
          <SelectField label="Status" value={values.status} onChange={set('status')} options={PROJECT_STATUSES} />
          <SelectField label="Priority" value={values.priority} onChange={set('priority')} options={PRIORITIES} />
          <TextField
            label="Planned start (optional)"
            type="date"
            value={values.plannedStartOn}
            onChange={set('plannedStartOn')}
            error={fieldErrors.plannedStartOn}
          />
          <TextField
            label="Due date (optional)"
            type="date"
            value={values.dueOn}
            onChange={set('dueOn')}
            error={fieldErrors.dueOn}
          />
        </div>
      </Panel>

      <div className="flex gap-2">
        <Button type="submit" icon={mode === 'create' ? FolderPlus : Save} loading={saving}>
          {mode === 'create' ? 'Create project' : 'Save changes'}
        </Button>
        <Button variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
