import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { MEMBER_ROLES } from './projectLabels.js';
import { addProjectMember } from './projectsApi.js';

// Active people the viewer may add: everyone for Admins, their own team for owner Managers (same rule as the server).
const loadPeople = (signal) => apiRequest('/employees/options', { signal });

/** Add a member to a project (PRJ-002). */
export function AddMemberDialog({ project, onClose, onSaved }) {
  const { data: people, error: loadError } = useApiData(loadPeople);
  const [employeeId, setEmployeeId] = useState('');
  const [memberRole, setMemberRole] = useState('MEMBER');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);

  const current = new Set(project.members.map((m) => m.employeeId));
  const options = (people ?? [])
    .filter((person) => !current.has(person.id))
    .map((person) => ({ value: String(person.id), label: `${person.displayName} · ${person.employeeCode}` }));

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
        <SelectField
          label="Person"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          options={options}
          placeholder={
            people ? (options.length ? 'Choose a person…' : 'Everyone you can add is already a member') : 'Loading…'
          }
          disabled={!people || options.length === 0}
          error={errors.employeeId}
        />
        <SelectField
          label="Role in this project"
          value={memberRole}
          onChange={(e) => setMemberRole(e.target.value)}
          options={MEMBER_ROLES}
          hint="Lead or Member is shown on the project; it does not change what they can edit."
        />
      </div>
    </Dialog>
  );
}
