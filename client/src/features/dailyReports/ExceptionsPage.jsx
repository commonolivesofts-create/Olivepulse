import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { CalendarCheck, CalendarPlus, Trash2 } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatDate } from '../../utils/format.js';
import { DailyUpdatesTabs } from './DailyReportParts.jsx';
import { EXCUSE_REASONS, excuseLabel } from './dailyReportLabels.js';
import { addExceptions, listExceptions, removeException } from './dailyReportsApi.js';

const PAGE_SIZE = 25;
const loadPeople = (signal) => apiRequest('/employees/options?workspace=tasks', { signal });

/** /daily-updates/exceptions — excused days (D-51). Admins; Managers only if granted, for their team. */
export function ExceptionsPage() {
  useDocumentTitle('Excused days');
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const load = useCallback(
    (signal) => listExceptions({ ...Object.fromEntries(new URLSearchParams(queryKey)), limit: PAGE_SIZE }, signal),
    [queryKey],
  );
  const { data: rows, meta, error, loading, reload } = useApiData(load);
  const { data: people } = useApiData(loadPeople);
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState(null);
  const [removing, setRemoving] = useState(null);

  const update = (changes) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value === '' || value == null) next.delete(key);
        else next.set(key, String(value));
      }
      if (!('page' in changes)) next.delete('page');
      return next;
    });
  const personOptions = (people ?? []).map((p) => ({
    value: String(p.id),
    label: `${p.displayName} · ${p.employeeCode}`,
  }));

  const remove = async () => {
    try {
      const { message } = await removeException(removing.id);
      setFlash({ tone: 'success', message });
      reload();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setRemoving(null);
  };

  return (
    <>
      <PageHeader
        title="Daily updates"
        actions={
          <Button variant="ink" icon={CalendarPlus} onClick={() => setAdding(true)}>
            Excuse days
          </Button>
        }
      />
      <DailyUpdatesTabs />
      <p className="mb-4 text-ink-muted">
        Excused days never count as missing reports (leave, sickness, trips, training).
      </p>
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}

      <Panel bodyClassName="">
        <FilterBar>
          <FilterSelect
            label="Employee"
            value={searchParams.get('employeeId') ?? ''}
            options={[{ value: '', label: 'Everyone' }, ...personOptions]}
            onChange={(employeeId) => update({ employeeId })}
          />
        </FilterBar>
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows?.length === 0 && (
          <EmptyState icon={CalendarCheck} title="No excused days">
            Use “Excuse days” to record leave or other absences.
          </EmptyState>
        )}
        {rows?.length > 0 && (
          <>
            <Table stack busy={loading}>
              <TableHead>
                <Th>Employee</Th>
                <Th>Day</Th>
                <Th>Reason</Th>
                <Th>Recorded by</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </TableHead>
              <TableBody>
                {rows.map((row) => (
                  <Tr key={row.id}>
                    <Td>
                      <span className="flex items-center gap-2">
                        <Avatar name={row.employee.displayName} />
                        {row.employee.displayName}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">{formatDate(row.workDate)}</Td>
                    <Td>
                      {excuseLabel(row.reasonCode)}
                      {row.note && <span className="block text-small text-ink-muted">{row.note}</span>}
                    </Td>
                    <Td className="text-ink-muted">{row.recordedBy ?? '—'}</Td>
                    <Td>
                      <Button
                        variant="ghost"
                        icon={Trash2}
                        iconOnly
                        label={`Remove ${row.employee.displayName} ${row.workDate}`}
                        onClick={() => setRemoving(row)}
                      />
                    </Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
            <div className="border-t border-line">
              <Pagination
                page={meta.page}
                limit={meta.limit}
                total={meta.total}
                onPageChange={(page) => update({ page })}
              />
            </div>
          </>
        )}
      </Panel>

      {adding && (
        <AddExceptionDialog
          personOptions={personOptions}
          onClose={() => setAdding(false)}
          onSaved={(message) => {
            setAdding(false);
            setFlash({ tone: 'success', message });
            reload();
          }}
        />
      )}
      {removing && (
        <Dialog
          open
          onClose={() => setRemoving(null)}
          title="Remove this excused day?"
          description={`${removing.employee.displayName} · ${formatDate(removing.workDate)}`}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button variant="danger" icon={Trash2} onClick={remove}>
                Remove
              </Button>
            </>
          }
        >
          <p className="text-ink-muted">If it is a working day without a report, it will count as missing again.</p>
        </Dialog>
      )}
    </>
  );
}

function AddExceptionDialog({ personOptions, onClose, onSaved }) {
  const [values, setValues] = useState({ employeeId: '', from: '', to: '', reasonCode: 'LEAVE', note: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (field) => (e) => setValues((prev) => ({ ...prev, [field]: e.target.value }));

  const save = async () => {
    const found = {};
    if (!values.employeeId) found.employeeId = 'Choose a person.';
    if (!values.from) found.from = 'Choose the first day.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    setFormError(null);
    try {
      const { message } = await addExceptions({
        employeeId: Number(values.employeeId),
        from: values.from,
        to: values.to || values.from,
        reasonCode: values.reasonCode,
        note: values.note,
      });
      onSaved(message);
    } catch (err) {
      setErrors(err.fieldErrors ?? {});
      setFormError(err.details ? null : err.message);
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="Excuse days"
      description="Only working days in the range are recorded."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button icon={CalendarPlus} onClick={save} loading={saving}>
            Excuse
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <SelectField
          label="Person"
          value={values.employeeId}
          onChange={set('employeeId')}
          options={personOptions}
          placeholder="Choose a person…"
          error={errors.employeeId}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField label="First day" type="date" value={values.from} onChange={set('from')} error={errors.from} />
          <TextField
            label="Last day (optional)"
            type="date"
            value={values.to}
            onChange={set('to')}
            error={errors.to}
            hint="Empty = just the first day"
          />
        </div>
        <SelectField label="Reason" value={values.reasonCode} onChange={set('reasonCode')} options={EXCUSE_REASONS} />
        <TextField
          label="Note (optional)"
          value={values.note}
          onChange={set('note')}
          maxLength={500}
          hint="Shown to the person and to Admins."
        />
      </div>
    </Dialog>
  );
}
