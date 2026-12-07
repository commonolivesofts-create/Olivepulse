import { useCallback, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import {
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  PlusCircle,
  Save,
  SlidersHorizontal,
  Wallet,
} from '../../components/ui/symbols.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { RequestTable } from './LeaveRequestParts.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { FormGrid } from '../../components/ui/FormGrid.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import {
  adjustLeaveBalance,
  fetchLeaveBalances,
  fetchLeaveLedger,
  listMyLeaveRequests,
  setLeaveOpening,
} from './leaveApi.js';
import { ENTRY_TYPES, YEAR_OPTIONS, currentYear, days } from './leaveLabels.js';

/** /hrms/my-leave — my balances (row 134, the "My balances" part). */
export function MyLeavePage() {
  useDocumentTitle('My leave');
  const { me, hasPermission } = useAuth();
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [year, setYear] = useState(currentYear());
  return (
    <>
      <PageHeader
        eyebrow="HRMS · Leave"
        title="My leave"
        description="Your days per leave type, where they come from, and your leave requests."
        actions={
          <>
            <EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />
            {hasPermission('leave_requests.apply') && entityId && (
              <LinkButton to="/hrms/leave/apply" variant="ink" icon={CalendarPlus}>
                Apply for leave
              </LinkButton>
            )}
          </>
        }
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {context && !entityId && <Alert tone="info">You are not assigned to an entity yet.</Alert>}
      {entityId && (
        <Balances
          key={`${entityId}-${year}`}
          entityId={entityId}
          employeeId={me.employee.id}
          year={year}
          onYear={setYear}
        />
      )}
      {entityId && hasPermission('leave_requests.apply') && (
        <MyRequests key={`r-${entityId}-${year}`} entityId={entityId} year={year} />
      )}
    </>
  );
}

/** /hrms/leave/balances/:employeeId — one person's balances, entries and (for HR) opening and adjustments. */
export function PersonLeavePage() {
  const { employeeId } = useParams();
  const [params, setParams] = useSearchParams();
  const entityId = params.get('entityId');
  const year = params.get('year') ?? currentYear();
  return (
    <>
      <BackLink to="/hrms/leave/balances">Leave balances</BackLink>
      {entityId ? (
        <Balances
          entityId={entityId}
          employeeId={employeeId}
          year={year}
          onYear={(y) => setParams({ entityId, year: y })}
          withHeader
        />
      ) : (
        <Alert tone="error">Open this page from Leave balances.</Alert>
      )}
    </>
  );
}

function Balances({ entityId, employeeId, year, onYear, withHeader = false }) {
  const { me, hasPermission } = useAuth();
  const load = useCallback(
    (signal) => fetchLeaveBalances({ entityId, employeeId, year }, signal),
    [entityId, employeeId, year],
  );
  const { data, error, loading, setData } = useApiData(load);
  const [open, setOpen] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [flash, setFlash] = useState(null);
  const [version, setVersion] = useState(0);
  useDocumentTitle(withHeader && data ? `Leave · ${data.employee.displayName}` : 'Leave');
  const canAdjust = hasPermission('leave_balances.adjust') && Number(employeeId) !== Number(me.employee.id);
  // Own view (My leave): the plain entitlement / used / pending / remaining; HR sees where the days come from.
  const detailed = withHeader;

  return (
    <>
      {withHeader && data && (
        <PageHeader
          eyebrow={`HRMS · Leave · ${data.entity.name}`}
          title={data.employee.displayName}
          actions={
            canAdjust &&
            data.types.length > 0 && (
              <>
                <Button variant="secondary" icon={PlusCircle} onClick={() => setDialog('opening')}>
                  Opening balance
                </Button>
                <Button icon={SlidersHorizontal} onClick={() => setDialog('adjust')}>
                  Adjust
                </Button>
              </>
            )
          }
        />
      )}
      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          {flash.message}
        </Alert>
      )}
      <Panel bodyClassName="">
        <FilterBar>
          <FilterSelect label="Year" value={year} options={YEAR_OPTIONS} onChange={onYear} />
        </FilterBar>
        {data?.leaveYear && (
          <p className="px-3 pt-2 text-small text-ink-muted">
            Leave year {formatDate(data.leaveYear.from)} – {formatDate(data.leaveYear.to)}.
            {!detailed && ' Remaining = entitlement − used − pending (days waiting for approval are reserved).'}
          </p>
        )}
        {loading && !data && <Spinner className="p-4" />}
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {data && data.types.length === 0 && <EmptyState icon={Wallet} title="No leave types in this entity yet" />}
        {data && data.types.length > 0 && (
          <Table stack>
            <TableHead>
              <Th>Leave type</Th>
              {detailed && <Th className="text-right">Opening + carried</Th>}
              {detailed && <Th className="text-right">Credited</Th>}
              {detailed && <Th className="text-right">Adjusted</Th>}
              {!detailed && <Th className="text-right">Entitlement</Th>}
              <Th className="text-right">{detailed ? 'Taken' : 'Used'}</Th>
              {detailed && <Th className="text-right">Expired</Th>}
              <Th className="text-right">Pending</Th>
              <Th className="text-right">{detailed ? 'Balance' : 'Remaining'}</Th>
              <Th>Entries</Th>
            </TableHead>
            <TableBody>
              {data.types.map((t) => (
                <Tr key={t.leaveType.id}>
                  <Td>
                    <span className="font-medium text-ink">{t.leaveType.name}</span>{' '}
                    {!t.leaveType.isPaid && <Badge>Unpaid</Badge>}
                  </Td>
                  {detailed && (
                    <Td className="text-right font-mono text-ink-muted tabular-nums">
                      {days(t.opening + t.carriedForward)}
                    </Td>
                  )}
                  {detailed && <Td className="text-right font-mono text-ink-muted tabular-nums">{days(t.accrued)}</Td>}
                  {detailed && <Td className="text-right font-mono text-ink-muted tabular-nums">{days(t.adjusted)}</Td>}
                  {!detailed && (
                    <Td className="text-right font-mono text-ink-muted tabular-nums">{days(t.entitlement)}</Td>
                  )}
                  <Td className="text-right font-mono text-ink-muted tabular-nums">{days(-t.used)}</Td>
                  {detailed && <Td className="text-right font-mono text-ink-muted tabular-nums">{days(-t.expired)}</Td>}
                  <Td className="text-right font-mono text-ink-muted tabular-nums">{days(t.pending)}</Td>
                  <Td
                    className={`text-right font-mono font-semibold tabular-nums ${(detailed ? t.balance : t.remaining) < 0 ? 'text-danger-text' : 'text-ink'}`}
                  >
                    {days(detailed ? t.balance : t.remaining)}
                  </Td>
                  <Td>
                    <Button
                      variant="ghost"
                      icon={open === t.leaveType.id ? ChevronUp : ChevronDown}
                      onClick={() => setOpen(open === t.leaveType.id ? null : t.leaveType.id)}
                    >
                      {open === t.leaveType.id ? 'Hide' : 'Show'}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {open && data && (
        <Ledger
          key={`${open}-${version}`}
          entityId={entityId}
          employeeId={employeeId}
          year={year}
          type={data.types.find((t) => t.leaveType.id === open).leaveType}
        />
      )}
      {dialog && data && (
        <BalanceDialog
          kind={dialog}
          data={data}
          year={year}
          onClose={() => setDialog(null)}
          onSaved={(next, message) => {
            setDialog(null);
            setData(next);
            setVersion((v) => v + 1);
            setFlash({ tone: 'success', message });
          }}
        />
      )}
    </>
  );
}

function Ledger({ entityId, employeeId, year, type }) {
  const load = useCallback(
    (signal) => fetchLeaveLedger({ entityId, employeeId, year, leaveTypeId: type.id }, signal),
    [entityId, employeeId, year, type.id],
  );
  const { data: rows, error } = useApiData(load);
  return (
    <Panel title={`${type.name} — entries in ${year}`} className="mt-4" bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {!rows && !error && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <p className="p-4 text-ink-muted">No entries in this year.</p>}
      {rows && rows.length > 0 && (
        <Table stack>
          <TableHead>
            <Th>Date</Th>
            <Th>Entry</Th>
            <Th className="text-right">Days</Th>
            <Th>Reason</Th>
            <Th>By</Th>
          </TableHead>
          <TableBody>
            {rows.map((e) => (
              <Tr key={e.id}>
                <Td className="whitespace-nowrap text-ink">{formatDate(e.effectiveDate)}</Td>
                <Td className="text-ink-muted">{ENTRY_TYPES[e.entryType] ?? e.entryType}</Td>
                <Td
                  className={`text-right font-mono tabular-nums ${e.units < 0 ? 'text-danger-text' : 'text-success-text'}`}
                >
                  {e.units > 0 ? `+${days(e.units)}` : days(e.units)}
                </Td>
                <Td className="text-ink-muted">{e.reason ?? '—'}</Td>
                <Td className="text-ink-muted">
                  {e.createdBy ?? 'System'} · {formatDateTime(e.createdAt)}
                </Td>
              </Tr>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function BalanceDialog({ kind, data, year, onClose, onSaved }) {
  const types = data.types.filter((t) => t.leaveType.status === 'ACTIVE');
  const [leaveTypeId, setLeaveTypeId] = useState(types[0] ? String(types[0].leaveType.id) : '');
  const [units, setUnits] = useState('');
  const [date, setDate] = useState(`${year}-${new Date().toISOString().slice(5, 10)}`);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saving, setSaving] = useState(false);
  const opening = kind === 'opening';

  const save = async () => {
    setSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const common = { leaveTypeId: Number(leaveTypeId), employeeId: data.employee.id, units: Number(units), reason };
      const { data: next, message } = opening
        ? await setLeaveOpening({ ...common, year: Number(year) })
        : await adjustLeaveBalance({ ...common, date });
      onSaved(next, message);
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
      title={opening ? `Opening balance ${year}` : 'Adjust balance'}
      description={
        opening
          ? 'The days a person starts the year with, e.g. from the old system. Once per leave type and year; later changes are adjustments.'
          : 'Add days (e.g. 1.5) or take days off (e.g. -1). The reason is kept with the entry.'
      }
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
            label="Leave type"
            value={leaveTypeId}
            onChange={(e) => setLeaveTypeId(e.target.value)}
            options={types.map((t) => ({ value: String(t.leaveType.id), label: t.leaveType.name }))}
          />
          <TextField
            label="Days"
            type="number"
            step={0.5}
            min={opening ? 0 : undefined}
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            error={errors.units}
          />
          {!opening && (
            <TextField
              label="Date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={errors.date}
            />
          )}
        </FormGrid>
        <TextAreaField
          label="Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
          maxLength={500}
        />
      </div>
    </Dialog>
  );
}

/** My leave requests of the year (row 134). */
function MyRequests({ entityId, year }) {
  const load = useCallback((signal) => listMyLeaveRequests({ entityId, year }, signal), [entityId, year]);
  const { data: rows, error } = useApiData(load);
  return (
    <Panel title={`My leave requests ${year}`} icon={ClipboardList} className="mt-4" bodyClassName="">
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {!rows && !error && <Spinner className="p-4" />}
      {rows && rows.length === 0 && <EmptyState icon={ClipboardList} title="No leave requests this year" />}
      {rows && rows.length > 0 && <RequestTable rows={rows} />}
    </Panel>
  );
}
