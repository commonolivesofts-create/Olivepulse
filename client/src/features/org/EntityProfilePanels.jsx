import { useCallback, useState } from 'react';
import { CalendarRange, Landmark, Plus, Save } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate } from '../../utils/format.js';
import { addFinancialYear, fetchFinancialYears, fetchStatutory, saveStatutory } from './orgApi.js';
import { MONTH_NAMES, STATUTORY_FIELDS } from './orgLabels.js';

const show = (v) => v || <span className="text-ink-muted">—</span>;

/** Stage 11D (row 9): the entity's registration and tax references. Private: only people with the permission. */
export function StatutoryPanel({ entityId, canEdit }) {
  const load = useCallback((signal) => fetchStatutory(entityId, signal), [entityId]);
  const { data, error, loading, reload } = useApiData(load);
  const [editing, setEditing] = useState(false);
  const [flash, setFlash] = useState(null);
  return (
    <Panel
      title="Statutory details"
      description="Private. Used on payroll documents and reports."
      icon={Landmark}
      className="mt-4"
      actions={
        canEdit &&
        data && (
          <Button variant="secondary" icon={Save} onClick={() => setEditing(true)}>
            Edit
          </Button>
        )
      }
    >
      {flash && (
        <Alert tone="success" className="mb-3">
          {flash}
        </Alert>
      )}
      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !data && <Spinner />}
      {data && (
        <DetailList
          items={STATUTORY_FIELDS.map((f) => ({
            label: f.label,
            value: show(data[f.name]),
          }))}
        />
      )}
      {editing && (
        <StatutoryDialog
          data={data}
          onClose={() => setEditing(false)}
          onDone={(message) => {
            setEditing(false);
            setFlash(message);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function StatutoryDialog({ data, onClose, onDone }) {
  const [v, setV] = useState(Object.fromEntries(STATUTORY_FIELDS.map((f) => [f.name, data[f.name] ?? ''])));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      onDone((await saveStatutory(data.entity.id, v)).message);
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
      title={`Statutory details of ${data.entity.name}`}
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
          {STATUTORY_FIELDS.map((f) => (
            <TextField
              key={f.name}
              label={f.label}
              hint={f.hint}
              value={v[f.name]}
              onChange={(e) => setV((p) => ({ ...p, [f.name]: e.target.value }))}
              maxLength={f.max}
              error={errors[f.name]}
            />
          ))}
        </FormGrid>
      </div>
    </Dialog>
  );
}

/** Stage 11D (row 10): the financial-year start month, dated; earlier settings are kept. */
export function FinancialYearPanel({ entityId, canEdit }) {
  const load = useCallback((signal) => fetchFinancialYears(entityId, signal), [entityId]);
  const { data, error, loading, reload } = useApiData(load);
  const [adding, setAdding] = useState(false);
  const [flash, setFlash] = useState(null);
  return (
    <Panel
      title="Financial year"
      description="Payroll frequency and cut-off are set in Payroll setup."
      icon={CalendarRange}
      className="mt-4"
      bodyClassName=""
      actions={
        canEdit &&
        data && (
          <Button variant="secondary" icon={Plus} onClick={() => setAdding(true)}>
            {data.history.length ? 'Change' : 'Set'}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3 p-4">
        {flash && <Alert tone="success">{flash}</Alert>}
        {error && <Alert tone="error">{error.message}</Alert>}
        {loading && !data && <Spinner />}
        {data && !data.current && <p className="text-small text-ink-muted">No financial year in force yet.</p>}
        {data?.current && (
          <DetailList
            items={[
              { label: 'Current financial year', value: data.current.label },
              { label: 'Runs', value: `${formatDate(data.current.from)} – ${formatDate(data.current.to)}` },
              { label: 'Starts in', value: data.current.startMonthName },
            ]}
          />
        )}
      </div>
      {data?.history.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>From</Th>
            <Th>Starts in</Th>
            <Th>Set by</Th>
          </TableHead>
          <TableBody>
            {data.history.map((r) => (
              <Tr key={r.id}>
                <Td className="whitespace-nowrap">{formatDate(r.effectiveFrom)}</Td>
                <Td>{r.startMonthName}</Td>
                <Td className="text-ink-muted">{r.createdBy ?? '—'}</Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
      {adding && (
        <FinancialYearDialog
          entityId={entityId}
          onClose={() => setAdding(false)}
          onDone={(message) => {
            setAdding(false);
            setFlash(message);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

function FinancialYearDialog({ entityId, onClose, onDone }) {
  const [startMonth, setStartMonth] = useState('4');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      onDone((await addFinancialYear(entityId, { startMonth: Number(startMonth), effectiveFrom })).message);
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
      title="Financial year"
      description="The new setting applies from the chosen date. Earlier settings and approved payrolls are not changed."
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
          <SelectField
            label="First month of the year"
            value={startMonth}
            onChange={(e) => setStartMonth(e.target.value)}
            options={MONTH_NAMES.map((m, i) => ({ value: String(i + 1), label: m }))}
            error={errors.startMonth}
          />
          <TextField
            label="Applies from (first of a month)"
            type="date"
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            error={errors.effectiveFrom}
          />
        </FormGrid>
      </div>
    </Dialog>
  );
}
