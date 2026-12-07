import { useCallback, useState } from 'react';
import { CalendarPlus, PartyPopper, Pencil, Save, Trash2 } from '../../components/ui/symbols.jsx';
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
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { createHoliday, listHolidays, removeHoliday, updateHoliday } from './hrmsApi.js';
import { HOLIDAY_TYPES, holidayTypeLabel, localToday } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

const thisYear = Number(localToday().slice(0, 4));
const YEARS = [thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => ({ value: String(y), label: String(y) }));

/** /hrms/holidays — the yearly holiday list of the active entity (spreadsheet row 46). */
export function HolidaysPage() {
  useDocumentTitle('Holidays');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [year, setYear] = useState(String(thisYear));
  const [editing, setEditing] = useState(null);

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Holidays"
        description="Holidays of the entity. A holiday on a weekly off stays a weekly off unless it is marked to replace it."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {entityId && (
              <Button variant="ink" icon={CalendarPlus} onClick={() => setEditing('new')}>
                Add holiday
              </Button>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <HolidayList
          key={`${entityId}-${year}`}
          entityId={entityId}
          year={year}
          onYear={setYear}
          editing={editing}
          setEditing={setEditing}
        />
      )}
    </>
  );
}

function HolidayList({ entityId, year, onYear, editing, setEditing }) {
  const load = useCallback((signal) => listHolidays(entityId, year, signal), [entityId, year]);
  const { data: rows, error, loading, reload } = useApiData(load);
  const [flash, setFlash] = useState(null);
  const [removing, setRemoving] = useState(null);

  const remove = async (holiday) => {
    setRemoving(holiday.id);
    setFlash(null);
    try {
      const { message } = await removeHoliday(holiday.id);
      setFlash({ tone: 'success', message });
      reload();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setRemoving(null);
  };

  return (
    <Panel bodyClassName="">
      <FilterBar>
        <FilterSelect label="Year" value={year} options={YEARS} onChange={onYear} />
      </FilterBar>
      {(flash || error) && (
        <Alert tone={flash?.tone ?? 'error'} className="m-3">
          {flash?.message ?? error.message}
        </Alert>
      )}
      {loading && !rows && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={PartyPopper} title={`No holidays in ${year} yet`} />}
      {rows && rows.length > 0 && (
        <Table stack busy={loading}>
          <TableHead>
            <Th>Holiday</Th>
            <Th>Date</Th>
            <Th>Type</Th>
            <Th>Paid</Th>
            <Th>On a weekly off</Th>
            <Th>Status</Th>
            <Th>Actions</Th>
          </TableHead>
          <TableBody>
            {rows.map((h) => (
              <Tr key={h.id}>
                <Td className="font-medium text-ink">{h.name}</Td>
                <Td className="whitespace-nowrap text-ink-muted">{formatDate(h.date)}</Td>
                <Td>
                  <Badge>{holidayTypeLabel(h.holidayType)}</Badge>
                </Td>
                <Td className="text-ink-muted">{h.isPaid ? 'Paid' : 'Unpaid'}</Td>
                <Td className="text-ink-muted">{h.overridesWeekOff ? 'Counts as holiday' : 'Stays weekly off'}</Td>
                <Td>
                  <Badge tone={h.status === 'ACTIVE' ? 'success' : 'neutral'}>
                    {h.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  </Badge>
                </Td>
                <Td>
                  <span className="flex gap-1">
                    <Button
                      variant="ghost"
                      icon={Pencil}
                      iconOnly
                      label={`Edit ${h.name}`}
                      onClick={() => setEditing(h)}
                    />
                    <Button
                      variant="ghost"
                      icon={Trash2}
                      iconOnly
                      label={`Remove ${h.name}`}
                      loading={removing === h.id}
                      onClick={() => remove(h)}
                    />
                  </span>
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {editing && (
        <HolidayDialog
          entityId={entityId}
          holiday={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setFlash({ tone: 'success', message });
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function HolidayDialog({ entityId, holiday, onClose, onSaved }) {
  const [values, setValues] = useState(
    holiday
      ? { ...holiday }
      : {
          date: localToday(),
          name: '',
          holidayType: 'PUBLIC',
          isPaid: true,
          overridesWeekOff: false,
          status: 'ACTIVE',
        },
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));
  const flag = (field) => (checked) => setValues((prev) => ({ ...prev, [field]: checked }));

  const submit = async () => {
    if (!values.name.trim()) {
      setErrors({ name: 'Enter a name.' });
      return;
    }
    setSaving(true);
    setErrors({});
    setFormError(null);
    const body = {
      date: values.date,
      name: values.name,
      holidayType: values.holidayType,
      isPaid: values.isPaid,
      overridesWeekOff: values.overridesWeekOff,
    };
    try {
      const { message } = holiday
        ? await updateHoliday(holiday.id, { ...body, status: values.status })
        : await createHoliday({ ...body, entityId: Number(entityId) });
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
      title={holiday ? `Edit ${holiday.name}` : 'Add holiday'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={Save} onClick={submit} loading={saving}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <FormGrid>
          <TextField label="Name" value={values.name} onChange={set('name')} error={errors.name} maxLength={150} />
          <TextField label="Date" type="date" value={values.date} onChange={set('date')} error={errors.date} />
          <SelectField label="Type" value={values.holidayType} onChange={set('holidayType')} options={HOLIDAY_TYPES} />
          {holiday && (
            <SelectField
              label="Status"
              value={values.status}
              onChange={set('status')}
              options={[
                { value: 'ACTIVE', label: 'Active' },
                { value: 'INACTIVE', label: 'Inactive' },
              ]}
            />
          )}
        </FormGrid>
        <Checkbox label="Paid holiday" checked={values.isPaid} onChange={flag('isPaid')} />
        <Checkbox
          label="If it falls on a weekly off, count it as a holiday"
          checked={values.overridesWeekOff}
          onChange={flag('overridesWeekOff')}
        />
      </div>
    </Dialog>
  );
}
