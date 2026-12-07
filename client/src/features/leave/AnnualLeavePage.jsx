import { useCallback, useState } from 'react';
import { CalendarCheck2, Pencil, Search, Users } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { allocateAnnualLeave, fetchAnnualLeave, setAnnualEntitlement } from './leaveApi.js';
import { currentYear, days } from './leaveLabels.js';

/**
 * /hrms/leave/annual — Annual Paid Leave (enhancement stage 3): choose an entity and a year, look at the preview,
 * then allocate to everyone (once; a second run adds nothing) or change one person's entitlement. Every write is
 * confirmed first and shows what will change.
 */

const thisYear = Number(currentYear());
const YEARS = [thisYear - 1, thisYear].map((y) => ({ value: String(y), label: String(y) }));
const SOURCE = {
  ENTITY: { label: 'Entity policy', tone: 'neutral' },
  OVERRIDE: { label: 'Own entitlement', tone: 'info' },
  NEW: { label: 'Default (new)', tone: 'warning' },
};

export function AnnualLeavePage() {
  useDocumentTitle('Annual Paid Leave');
  const { context, error } = useActiveEntity();
  const [draft, setDraft] = useState({ entityId: '', year: String(thisYear) });
  const [applied, setApplied] = useState(null);
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="Annual Paid Leave"
        description="Give every employee of an entity their yearly paid leave (5 days by default), and change it for one person. Existing entitlements and used days are kept."
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      <Panel bodyClassName="">
        <FilterBar>
          <FilterSelect
            label="Entity"
            value={draft.entityId}
            onChange={(entityId) => setDraft((d) => ({ ...d, entityId }))}
            options={[
              { value: '', label: 'Choose entity' },
              ...(context?.entities ?? []).map((e) => ({ value: String(e.id), label: e.name })),
            ]}
          />
          <FilterSelect
            label="Leave year"
            value={draft.year}
            onChange={(year) => setDraft((d) => ({ ...d, year }))}
            options={YEARS}
          />
          <Button icon={Search} disabled={!draft.entityId} onClick={() => setApplied({ ...draft })}>
            Show
          </Button>
        </FilterBar>
        {!applied && <EmptyState icon={Users} title="Choose an entity and a leave year, then select Show" />}
        {applied && <Allocation key={`${applied.entityId}-${applied.year}`} {...applied} />}
      </Panel>
    </>
  );
}

function Allocation({ entityId, year }) {
  const load = useCallback((signal) => fetchAnnualLeave({ entityId, year }, signal), [entityId, year]);
  const { data, error, loading, setData } = useApiData(load);
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(null);
  const [flash, setFlash] = useState(null);
  if (error)
    return (
      <Alert tone="error" className="m-3">
        {error.message}
      </Alert>
    );
  if (loading && !data) return <Spinner className="p-4" />;
  if (!data) return null;
  return (
    <div className="p-3">
      {flash && (
        <Alert tone={flash.tone} className="mb-3">
          {flash.message}
        </Alert>
      )}
      <KpiGrid className="mb-4">
        <KpiCard label="Employees" value={data.totals.people} icon={Users} />
        <KpiCard label="Already allocated" value={data.totals.alreadyAllocated} icon={CalendarCheck2} tone="success" />
        <KpiCard label="Waiting for allocation" value={data.totals.toAllocate} icon={CalendarCheck2} tone="warning" />
        <KpiCard label="Days to allocate" value={data.totals.days} format={days} icon={CalendarCheck2} />
      </KpiGrid>
      <div className="mb-3 flex flex-col gap-1 text-small text-ink-muted">
        <p>
          Leave type: <strong className="text-ink">{data.leaveType.name}</strong>{' '}
          {data.leaveType.exists ? '(existing, reused)' : '(will be created: paid, no negative balance)'}. Entity
          policy: <strong className="text-ink">{days(data.policy.entitlementDays)} days a year</strong>{' '}
          {data.policy.exists ? '(existing, kept as it is)' : '(will be created; unused days are not carried forward)'}.
        </p>
        <p>
          Leave year 1 January – 31 December {year}. Someone who joined during the year gets a part of the year (months
          left, rounded down to half days).
        </p>
        {!data.autoCredits && (
          <p className="text-warning-text">
            Automatic credits are off, so new joiners only get their leave when you allocate again. Turn them on in
            Leave balances → Credits.
          </p>
        )}
      </div>
      <div className="mb-3">
        <Button icon={CalendarCheck2} disabled={data.totals.toAllocate === 0} onClick={() => setConfirming(true)}>
          {data.totals.toAllocate === 0
            ? 'Everyone has it'
            : `Allocate to ${data.totals.toAllocate} employee${data.totals.toAllocate === 1 ? '' : 's'}`}
        </Button>
      </div>
      <Table maxHeight="max-h-[60vh]" stack>
        <TableHead>
          <Th>Employee</Th>
          <Th>From</Th>
          <Th>Entitlement</Th>
          <Th>Source</Th>
          <Th>Allocated</Th>
          <Th>Will add</Th>
          <Th>Used</Th>
          <Th>Pending</Th>
          <Th>Remaining</Th>
          <Th label="Change">
            <span className="sr-only">Change</span>
          </Th>
        </TableHead>
        <TableBody>
          {data.rows.map((r) => (
            <Tr key={r.employee.id}>
              <Td>
                {r.employee.name} <CodeChip>{r.employee.employeeCode}</CodeChip>
              </Td>
              <Td className="whitespace-nowrap">{formatDate(r.firstDay)}</Td>
              <Td className="font-mono tabular-nums">{days(r.entitlementDays)}</Td>
              <Td>
                <Badge tone={SOURCE[r.source].tone}>{SOURCE[r.source].label}</Badge>
              </Td>
              <Td className="font-mono tabular-nums">{r.allocated ? days(r.allocated) : '—'}</Td>
              <Td className="font-mono tabular-nums">{r.willAdd ? days(r.willAdd) : '—'}</Td>
              <Td className="font-mono tabular-nums">{days(r.usedDays)}</Td>
              <Td className="font-mono tabular-nums">{days(r.pending)}</Td>
              <Td className="font-mono font-semibold tabular-nums">{days(r.remaining)}</Td>
              <Td>
                <Button variant="ghost" icon={Pencil} disabled={!data.leaveType.exists} onClick={() => setEditing(r)}>
                  Change
                </Button>
              </Td>
            </Tr>
          ))}
        </TableBody>
      </Table>
      {confirming && (
        <ConfirmAllocation
          data={data}
          onClose={() => setConfirming(false)}
          onDone={(result, message) => {
            setData(result.preview);
            setFlash({ tone: 'success', message });
            setConfirming(false);
          }}
        />
      )}
      {editing && (
        <EntitlementDialog
          entityId={entityId}
          year={year}
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={async (message) => {
            setEditing(null);
            setFlash({ tone: 'success', message });
            setData((await fetchAnnualLeave({ entityId, year })).data);
          }}
        />
      )}
    </div>
  );
}

function ConfirmAllocation({ data, onClose, onDone }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await allocateAnnualLeave({ entityId: data.entity.id, year: data.year, confirm: true });
      onDone(res.data, res.message);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Allocate Annual Paid Leave ${data.year}`}
      description={`${data.entity.name}: ${data.totals.toAllocate} employee(s) get ${days(data.totals.days)} day(s) in total. People who already have it are skipped, and nothing existing is changed.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={CalendarCheck2} onClick={save} loading={saving}>
            Allocate
          </Button>
        </>
      }
    >
      {error && <Alert tone="error">{error}</Alert>}
      <ul className="list-disc pl-5 text-small text-ink-muted">
        {!data.leaveType.exists && <li>Creates the leave type “{data.leaveType.name}” (paid, no negative balance).</li>}
        {!data.policy.exists && (
          <li>Creates the entity policy: {days(data.policy.entitlementDays)} days a year, nothing carried forward.</li>
        )}
        <li>Posts each person’s yearly credit once and records it in the audit log.</li>
      </ul>
    </Dialog>
  );
}

/** Change one person's entitlement: preview first (what changes, balance after), then confirm. */
function EntitlementDialog({ entityId, year, row, onClose, onSaved }) {
  const [value, setValue] = useState(String(row.entitlementDays));
  const [reason, setReason] = useState('');
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const body = () => ({
    entityId: Number(entityId),
    year: Number(year),
    employeeId: row.employee.id,
    entitlementDays: Number(value),
    reason,
  });
  const run = async (confirm) => {
    setBusy(true);
    setError(null);
    try {
      const res = await setAnnualEntitlement({ ...body(), confirm });
      if (confirm) await onSaved(res.message);
      else setPlan(res.data.plan);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Annual Paid Leave · ${row.employee.name}`}
      description="Set this person's own yearly entitlement. If this year's credit is already posted, the difference is added or taken off as an adjustment; days already used are kept."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {plan ? (
            <Button icon={CalendarCheck2} onClick={() => run(true)} loading={busy}>
              Confirm
            </Button>
          ) : (
            <Button icon={Search} onClick={() => run(false)} loading={busy}>
              Check change
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && <Alert tone="error">{error}</Alert>}
        <FormGrid>
          <TextField
            label="Days a year"
            type="number"
            step={0.5}
            min={0}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setPlan(null);
            }}
          />
        </FormGrid>
        <TextAreaField
          label="Reason"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setPlan(null);
          }}
          maxLength={500}
        />
        {plan && (
          <Alert tone="info">
            Entitlement {plan.current == null ? '—' : days(plan.current)} → {days(plan.entitlementDays)} days a year.{' '}
            {plan.creditPosted
              ? `Balance ${days(plan.balanceBefore)} → ${days(plan.balanceAfter)} (adjustment ${plan.change > 0 ? '+' : ''}${days(plan.change)}).`
              : 'This year’s credit is not posted yet; it will use the new entitlement.'}
          </Alert>
        )}
      </div>
    </Dialog>
  );
}
