import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { FolderPlus } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { PRIORITIES, PROJECT_STATUSES } from './projectLabels.js';
import { createSubProject, fetchProject, fetchSubProjectLeadOptions } from './projectsApi.js';

const MAX_LEADS = 20;

/**
 * /projects/:id/sub-projects/new — a sub-project of a project (D-98, D-99): created by the project's Leads, its owner
 * or an Admin, and led by the people chosen here (any active employee). They are told by a notification (D-102).
 */
export function NewSubProjectPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchProject(id, signal), [id]);
  const { data: parent, error, loading } = useApiData(load);
  useDocumentTitle(parent ? `New sub-project of ${parent.name}` : 'New sub-project');

  return (
    <>
      <BackLink to={`/projects/${id}`}>{parent?.name ?? 'Project'}</BackLink>
      <PageHeader
        title="New sub-project"
        description={
          parent ? `A smaller part of ${parent.projectCode} · ${parent.name}, with its own Leads and tasks.` : ''
        }
      />
      {loading && !parent && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {parent && !parent.can.createSubProject && (
        <Alert tone="info">
          {parent.parent
            ? 'A sub-project cannot have its own sub-projects.'
            : 'Only a Lead or the owner of this project, or an Admin, can add sub-projects.'}
        </Alert>
      )}
      {parent?.can.createSubProject && <SubProjectForm parent={parent} />}
    </>
  );
}

function SubProjectForm({ parent }) {
  const navigate = useNavigate();
  const { me } = useAuth();
  const loadPeople = useCallback((signal) => fetchSubProjectLeadOptions(parent.id, signal), [parent.id]);
  const { data: people, error: peopleError } = useApiData(loadPeople);
  const [values, setValues] = useState({
    name: '',
    description: '',
    status: 'PLANNED',
    priority: parent.priority,
    plannedStartOn: '',
    dueOn: '',
  });
  const [leads, setLeads] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));

  const options = (people ?? []).map((person) => ({
    value: String(person.id),
    label: `${person.displayName}${person.id === me.employee.id ? ' (you)' : ''}`,
    description: person.jobTitle ?? person.employeeCode,
  }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = {};
    if (!values.name.trim()) errors.name = 'Enter a name for the sub-project.';
    if (leads.length === 0) errors.leadEmployeeIds = 'Choose at least one person to lead the sub-project.';
    if (values.plannedStartOn && values.dueOn && values.plannedStartOn > values.dueOn) {
      errors.dueOn = 'The due date cannot be before the planned start.';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSaving(true);
    try {
      const { data } = await createSubProject(parent.id, { ...values, leadEmployeeIds: leads.map(Number) });
      navigate(`/projects/${data.id}`, {
        state: { flash: { tone: 'success', message: 'Sub-project created. Its Leads have been told.' } },
      });
    } catch (error) {
      if (error.details) setFieldErrors(error.fieldErrors);
      setFormError(error.message);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="op-form">
      {formError && <Alert tone="error">{formError}</Alert>}

      <Panel title="Sub-project">
        <div className="op-fields grid grid-cols-1 gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4">
          <TextField
            label="Name"
            value={values.name}
            onChange={set('name')}
            error={fieldErrors.name}
            maxLength={150}
            className="col-span-full"
            autoFocus
          />
          <TextField
            label="Owner"
            value={parent.owner?.displayName ?? '—'}
            disabled
            hint="The same owner as the main project."
          />
          <TextField label="Project code" value="Given automatically" disabled />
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

      <Panel
        title="Who leads it"
        description="Leads plan the sub-project's tasks and can give them to anyone. You become a Lead too."
      >
        <div className="flex flex-col gap-3">
          {peopleError && <Alert tone="error">Could not load people.</Alert>}
          <SearchSelect
            label="Leads"
            multiple
            value={leads}
            onChange={(next) => setLeads(next.slice(0, MAX_LEADS))}
            groups={[{ options }]}
            placeholder={people ? 'Choose people…' : 'Loading…'}
            disabled={!people}
            error={fieldErrors.leadEmployeeIds}
            hint={`Anyone in the company, up to ${MAX_LEADS} people. Each one gets a notification.`}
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
        <Button type="submit" icon={FolderPlus} loading={saving}>
          Create sub-project
        </Button>
        <Button variant="secondary" onClick={() => navigate(-1)} disabled={saving}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
