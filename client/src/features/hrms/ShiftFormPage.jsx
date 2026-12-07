import { useCallback, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Checkbox } from '../../components/ui/Checkbox.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { FieldError, TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { createShift, fetchShift, updateShift } from './hrmsApi.js';
import { WEEKDAY_NAMES, formatMinutes } from './hrmsLabels.js';

const STATUSES = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

const toMinutes = (time) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};
/** Working minutes of a timing, or null when the times are not complete. */
const workingMinutes = (start, end, breakMinutes, overnight) => {
  if (!/^\d{2}:\d{2}$/.test(start ?? '') || !/^\d{2}:\d{2}$/.test(end ?? '')) return null;
  const span = overnight ? toMinutes(end) + 1440 - toMinutes(start) : toMinutes(end) - toMinutes(start);
  return span - (Number(breakMinutes) || 0);
};

const blankWeek = () =>
  [1, 2, 3, 4, 5, 6, 7].map((weekdayIso) => ({
    weekdayIso,
    isWeekOff: weekdayIso === 7,
    custom: false,
    startTime: '',
    endTime: '',
    breakMinutes: '',
  }));

export function NewShiftPage() {
  useDocumentTitle('New shift');
  const [params] = useSearchParams();
  const entityId = params.get('entityId');
  return (
    <>
      <BackLink to="/hrms/shifts">Shifts</BackLink>
      {!entityId ? (
        <Alert tone="error">Open this page from the Shifts list.</Alert>
      ) : (
        <ShiftForm
          mode="create"
          entityId={Number(entityId)}
          initial={{
            code: '',
            name: '',
            startTime: '09:00',
            endTime: '17:30',
            breakMinutes: '30',
            minMinutes: '240',
            expectedMinutes: '',
            isOvernight: false,
            status: 'ACTIVE',
            weekdays: blankWeek(),
          }}
        />
      )}
    </>
  );
}

export function EditShiftPage() {
  const { id } = useParams();
  const load = useCallback((signal) => fetchShift(id, signal), [id]);
  const { data: shift, error, loading } = useApiData(load);
  useDocumentTitle(shift ? `Edit ${shift.name}` : 'Edit shift');

  return (
    <>
      <BackLink to="/hrms/shifts">Shifts</BackLink>
      {loading && !shift && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {shift && (
        <ShiftForm
          mode="edit"
          shift={shift}
          initial={{
            code: shift.code,
            name: shift.name,
            startTime: shift.startTime,
            endTime: shift.endTime,
            breakMinutes: String(shift.breakMinutes),
            minMinutes: String(shift.minMinutes),
            expectedMinutes: String(shift.expectedMinutes),
            isOvernight: shift.isOvernight,
            status: shift.status,
            weekdays: blankWeek().map((blank) => {
              const day = shift.weekdays.find((d) => d.weekdayIso === blank.weekdayIso);
              if (!day) return { ...blank, isWeekOff: false };
              return {
                weekdayIso: day.weekdayIso,
                isWeekOff: day.isWeekOff,
                custom: Boolean(day.startTime),
                startTime: day.startTime ?? '',
                endTime: day.endTime ?? '',
                breakMinutes: day.breakMinutes == null ? '' : String(day.breakMinutes),
              };
            }),
          }}
        />
      )}
    </>
  );
}

/** Create/edit form of a shift (rows 39, 40, 45). Save and Cancel sit in the page header. */
function ShiftForm({ mode, entityId, shift, initial }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const formId = 'shift-form';
  const set = (field) => (event) => setValues((prev) => ({ ...prev, [field]: event.target.value }));
  const setDay = (iso, changes) =>
    setValues((prev) => ({
      ...prev,
      weekdays: prev.weekdays.map((d) => (d.weekdayIso === iso ? { ...d, ...changes } : d)),
    }));
  const working = workingMinutes(values.startTime, values.endTime, values.breakMinutes, values.isOvernight);

  const submit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const errors = {};
    if (!values.name.trim()) errors.name = 'Enter a name.';
    if (!values.code.trim()) errors.code = 'Enter a code.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const body = {
      code: values.code,
      name: values.name,
      startTime: values.startTime,
      endTime: values.endTime,
      breakMinutes: Number(values.breakMinutes) || 0,
      minMinutes: Number(values.minMinutes) || 0,
      isOvernight: values.isOvernight,
      weekdays: values.weekdays.map((d) => ({
        weekdayIso: d.weekdayIso,
        isWeekOff: d.isWeekOff,
        startTime: !d.isWeekOff && d.custom ? d.startTime : null,
        endTime: !d.isWeekOff && d.custom ? d.endTime : null,
        breakMinutes: !d.isWeekOff && d.custom && d.breakMinutes !== '' ? Number(d.breakMinutes) : null,
      })),
    };
    // Empty = worked out from the hours by the server.
    if (values.expectedMinutes !== '') body.expectedMinutes = Number(values.expectedMinutes);

    setSaving(true);
    try {
      if (mode === 'create') await createShift({ ...body, entityId });
      else await updateShift(shift.id, { ...body, status: values.status });
      navigate('/hrms/shifts');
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
        title={mode === 'create' ? 'New shift' : `Edit ${shift.name}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => navigate('/hrms/shifts')}>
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
        {mode === 'edit' && (
          <Alert tone="info">
            Changes apply from now on. Attendance days calculated earlier keep the hours they were calculated with.
          </Alert>
        )}
        <Panel title="Shift">
          <FormGrid>
            <TextField
              label="Name"
              value={values.name}
              onChange={set('name')}
              error={fieldErrors.name}
              maxLength={100}
              autoFocus={mode === 'create'}
            />
            <TextField
              label="Code"
              value={values.code}
              onChange={set('code')}
              error={fieldErrors.code}
              maxLength={20}
              hint="Unique in the entity, e.g. DAY. Saved in capitals."
            />
            {mode === 'edit' && (
              <SelectField
                label="Status"
                value={values.status}
                onChange={set('status')}
                options={STATUSES}
                error={fieldErrors.status}
              />
            )}
          </FormGrid>
        </Panel>

        <Panel title="Default hours" description="Used on every workday unless the day has its own hours below.">
          <FormGrid>
            <TextField
              label="Start"
              type="time"
              value={values.startTime}
              onChange={set('startTime')}
              error={fieldErrors.startTime}
            />
            <TextField
              label="End"
              type="time"
              value={values.endTime}
              onChange={set('endTime')}
              error={fieldErrors.endTime}
            />
            <TextField
              label="Break (minutes)"
              type="number"
              min={0}
              value={values.breakMinutes}
              onChange={set('breakMinutes')}
              error={fieldErrors.breakMinutes}
            />
            <TextField
              label="Expected minutes (optional)"
              type="number"
              min={0}
              value={values.expectedMinutes}
              onChange={set('expectedMinutes')}
              error={fieldErrors.expectedMinutes}
              hint={
                working != null && working > 0
                  ? `Empty = ${working} (${formatMinutes(working)}): the hours minus the break.`
                  : 'Empty = the hours minus the break.'
              }
            />
            <TextField
              label="Minimum minutes"
              type="number"
              min={0}
              value={values.minMinutes}
              onChange={set('minMinutes')}
              error={fieldErrors.minMinutes}
              hint="The least working time for the day to count; the half-day rules come with attendance policies."
            />
          </FormGrid>
          <div className="mt-3">
            <Checkbox
              label="Overnight: ends on the next day (the attendance date is the start date)"
              checked={values.isOvernight}
              onChange={(isOvernight) => setValues((prev) => ({ ...prev, isOvernight }))}
            />
          </div>
        </Panel>

        <Panel
          title="Days of the week"
          description="Tick the weekly offs; give a day its own hours only when it differs."
          bodyClassName=""
        >
          {fieldErrors.weekdays && (
            <div className="px-4 pt-3">
              <FieldError>{fieldErrors.weekdays}</FieldError>
            </div>
          )}
          <Table stack minWidth="min-w-0">
            <TableHead>
              <Th>Day</Th>
              <Th>Weekly off</Th>
              <Th>Own hours</Th>
              <Th>Start</Th>
              <Th>End</Th>
              <Th>Break (min)</Th>
            </TableHead>
            <TableBody>
              {values.weekdays.map((day) => {
                const error = fieldErrors[`weekdays.${day.weekdayIso - 1}`];
                const editable = !day.isWeekOff && day.custom;
                return (
                  <Tr key={day.weekdayIso}>
                    <Td className="font-medium text-ink">
                      {WEEKDAY_NAMES[day.weekdayIso - 1]}
                      {error && <FieldError>{error}</FieldError>}
                    </Td>
                    <Td>
                      <Checkbox
                        label={`${WEEKDAY_NAMES[day.weekdayIso - 1]} is a weekly off`}
                        hideLabel
                        checked={day.isWeekOff}
                        onChange={(isWeekOff) => setDay(day.weekdayIso, { isWeekOff })}
                      />
                    </Td>
                    <Td>
                      <Checkbox
                        label={`${WEEKDAY_NAMES[day.weekdayIso - 1]} has its own hours`}
                        hideLabel
                        checked={day.custom && !day.isWeekOff}
                        locked={day.isWeekOff}
                        lockedReason="A weekly off has no hours."
                        onChange={(custom) =>
                          setDay(day.weekdayIso, {
                            custom,
                            startTime: day.startTime || values.startTime,
                            endTime: day.endTime || values.endTime,
                          })
                        }
                      />
                    </Td>
                    <Td>
                      {editable ? (
                        <TextField
                          label={`${WEEKDAY_NAMES[day.weekdayIso - 1]} start`}
                          hideLabel
                          type="time"
                          value={day.startTime}
                          onChange={(e) => setDay(day.weekdayIso, { startTime: e.target.value })}
                        />
                      ) : (
                        <span className="font-mono text-ink-muted">{day.isWeekOff ? '—' : values.startTime}</span>
                      )}
                    </Td>
                    <Td>
                      {editable ? (
                        <TextField
                          label={`${WEEKDAY_NAMES[day.weekdayIso - 1]} end`}
                          hideLabel
                          type="time"
                          value={day.endTime}
                          onChange={(e) => setDay(day.weekdayIso, { endTime: e.target.value })}
                        />
                      ) : (
                        <span className="font-mono text-ink-muted">{day.isWeekOff ? '—' : values.endTime}</span>
                      )}
                    </Td>
                    <Td>
                      {editable ? (
                        <TextField
                          label={`${WEEKDAY_NAMES[day.weekdayIso - 1]} break`}
                          hideLabel
                          type="number"
                          min={0}
                          value={day.breakMinutes}
                          placeholder={String(values.breakMinutes)}
                          onChange={(e) => setDay(day.weekdayIso, { breakMinutes: e.target.value })}
                        />
                      ) : (
                        <span className="font-mono text-ink-muted">{day.isWeekOff ? '—' : values.breakMinutes}</span>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </TableBody>
          </Table>
        </Panel>
      </form>
    </>
  );
}
