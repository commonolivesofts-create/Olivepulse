import { useCallback, useState } from 'react';
import { UserPlus } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { SearchSelect } from '../../components/ui/SearchSelect.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { MEMBER_ROLES } from './projectLabels.js';
import { addProjectMember, fetchMemberOptions } from './projectsApi.js';

/**
 * Add a member to a project (PRJ-002). The server lists who may be added: anyone for Admins and the project's Leads
 * (D-93), the own team for others. Only Admins (and a parent project's Leads) can add someone as Lead (D-94).
 */
export function AddMemberDialog({ project, onClose, onSaved }) {
  const load = useCallback((signal) => fetchMemberOptions(project.id, signal), [project.id]);
  const { data: people, error: loadError } = useApiData(load);
  const [employeeId, setEmployeeId] = useState('');
  const [memberRole, setMemberRole] = useState('MEMBER');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const options = (people ?? []).map((person) => ({
    value: String(person.id),
    label: person.displayName,
    description: person.jobTitle ?? person.employeeCode,
  }));

  const save = async () => {
    if (!employeeId) {
      setErrors({ employeeId: 'Choose a person.' });
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const { data, message } = await addProjectMember(project.id, Number(employeeId), memberRole);
      onSaved(data, message);
    } catch (err) {
      setErrors(err.fieldErrors);
      setFormError(err.details ? null : err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add member"
      description={`Who should work on ${project.name}?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button icon={UserPlus} onClick={save} loading={saving}>
            Add member
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {(formError || loadError) && <Alert tone="error">{formError ?? 'Could not load people.'}</Alert>}
        <SearchSelect
          label="Person"
          value={employeeId}
          onChange={setEmployeeId}
          groups={[{ options }]}
          placeholder={
            people ? (options.length ? 'Choose a person…' : 'Everyone you can add is already a member') : 'Loading…'
          }
          disabled={!people || options.length === 0}
          error={errors.employeeId}
        />
        {project.can.makeLead && (
          <SelectField
            label="Role in this project"
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value)}
            options={MEMBER_ROLES}
            hint="A Lead can give this project's tasks to anyone and add sub-projects."
          />
        )}
      </div>
    </Dialog>
  );
}
