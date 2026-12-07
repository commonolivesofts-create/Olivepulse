import { useCallback, useState } from 'react';
import { CheckCircle2, Lock, LockOpen, ShieldCheck } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchMonthStatus, listMonths, monthAction } from './hrmsApi.js';
import { monthLabel, shiftMonth, thisMonth } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

const MONTH_STATUS = {
  OPEN: { label: 'Open', tone: 'neutral' },
  APPROVED: { label: 'Approved', tone: 'info' },
  LOCKED: { label: 'Locked', tone: 'success' },
};
const thisYear = Number(thisMonth().slice(0, 4));
const YEARS = [thisYear - 1, thisYear, thisYear + 1].map((y) => ({ value: String(y), label: String(y) }));

/** /hrms/attendance/approval — approve, lock and reopen attendance months (spreadsheet row 98). */
export function MonthApprovalPage() {
  useDocumentTitle('Month approval');
  const { context, entityId, setEntityId, error } = useActiveEntity();
  const [year, setYear] = useState(String(thisYear));
  const [month, setMonth] = useState(shiftMonth(thisMonth(), -1));
  const [version, setVersion] = useState(0);

  return (
    <>
      <PageHeader
        eyebrow="HRMS"
        title="Month approval"
        description="Approve a finished month when every day is resolved, then lock it for payroll. An approved or locked month cannot be changed until it is reopened with a reason."
        actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
      />
      {error && <Alert tone="error">{error.message}</Alert>}
      {entityId && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <Months
            key={`${entityId}-${year}-${version}`}
            entityId={entityId}
            year={year}
            onYear={setYear}
            selected={month}
            onSelect={setMonth}
          />
          <MonthPanel
            key={`${entityId}-${month}`}
            entityId={entityId}
            month={month}
            onChanged={() => setVersion((v) => v + 1)}
          />
        </div>
      )}
    </>
  );
}

function Months({ entityId, year, onYear, selected, onSelect }) {
  const load = useCallback((signal) => listMonths(entityId, year, signal), [entityId, year]);
  const { data, error } = useApiData(load);
  return (
    <Panel bodyClassName="">
      <FilterBar>
        <FilterSelect label="Year" value={year} options={YEARS} onChange={onYear} />
      </FilterBar>
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {!data && !error && <Spinner className="p-4" />}
      {data && (
        <ul className="divide-y divide-line">
          {data.map((m) => (
            <li key={m.month}>
              <button
                type="button"
                onClick={() => onSelect(m.month)}
                aria-current={m.month === selected ? 'true' : undefined}
                className={`flex min-h-touch w-full items-center justify-between gap-2 px-4 py-2 text-left hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-primary ${
                  m.month === selected ? 'bg-primary-soft font-semibold text-ink' : 'text-ink'
                }`}
              >
                <span>{monthLabel(m.month)}</span>
                <Badge tone={MONTH_STATUS[m.status].tone}>{MONTH_STATUS[m.status].label}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function MonthPanel({ entityId, month, onChanged }) {
  const load = useCallback((signal) => fetchMonthStatus(entityId, month, signal), [entityId, month]);
  const { data, error, loading, setData } = useApiData(load);
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState(null);
  const [reopening, setReopening] = useState(false);

  const act = async (action, extra = {}) => {
    setBusy(action);
    setFlash(null);
    try {
      const { data: next, message } = await monthAction(action, { entityId: Number(entityId), month, ...extra });
      setData(next);
      setFlash({ tone: 'success', message });
      onChanged();
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
    setBusy(null);
  };

  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!data) return null;
  const s = data.summary;
  const status = MONTH_STATUS[data.status];
  return (
    <Panel title={monthLabel(month)} icon={ShieldCheck} actions={<Badge tone={status.tone}>{status.label}</Badge>}>
      <div className="flex flex-col gap-4">
        {flash && <Alert tone={flash.tone}>{flash.message}</Alert>}
        {!data.finished && data.status === 'OPEN' && (
          <Alert tone="info">This month is not over yet. It can be approved after its last day.</Alert>
        )}
        <StatGrid
          columns={4}
          items={[
            { label: 'People', value: s.people },
            { label: 'Days to check', value: s.needsReview, tone: 'warning' },
            { label: 'Workdays not calculated', value: s.notCalculated, tone: 'warning' },
            { label: 'Absent days', value: s.byStatus.ABSENT ?? 0 },
          ]}
        />
        {s.unresolved > 0 && data.status === 'OPEN' && (
          <p className="text-small text-ink-muted">
            Open the Attendance month view to find the days to check; use Calculate on the Attendance page for days not
            calculated.
          </p>
        )}
        <DetailList
          items={[
            {
              label: 'Approved',
              value: data.approvedAt ? `${data.approvedBy} · ${formatDateTime(data.approvedAt)}` : '—',
            },
            { label: 'Locked', value: data.lockedAt ? `${data.lockedBy} · ${formatDateTime(data.lockedAt)}` : '—' },
            {
              label: 'Last reopened',
              value: data.reopenedAt
                ? `${data.reopenedBy} · ${formatDateTime(data.reopenedAt)} · “${data.reopenReason}”`
                : '—',
              wide: true,
            },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          {data.status === 'OPEN' && (
            <Button
              icon={CheckCircle2}
              loading={busy === 'approve'}
              disabled={!data.finished || s.unresolved > 0}
              onClick={() => act('approve')}
            >
              Approve month
            </Button>
          )}
          {data.status === 'APPROVED' && (
            <Button icon={Lock} loading={busy === 'lock'} onClick={() => act('lock')}>
              Lock for payroll
            </Button>
          )}
          {data.status !== 'OPEN' && (
            <Button variant="secondary" icon={LockOpen} onClick={() => setReopening(true)}>
              Reopen
            </Button>
          )}
        </div>
      </div>
      {reopening && (
        <ReopenDialog
          onClose={() => setReopening(false)}
          onReopen={async (reason) => {
            setReopening(false);
            await act('reopen', { reason });
          }}
        />
      )}
    </Panel>
  );
}

function ReopenDialog({ onClose, onReopen }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  return (
    <Dialog
      open
      onClose={onClose}
      title="Reopen this month"
      description="Corrections and recalculation become possible again. The reason is kept in the audit log."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon={LockOpen}
            onClick={() => (reason.trim().length < 3 ? setError('Give the reason for reopening.') : onReopen(reason))}
          >
            Reopen
          </Button>
        </>
      }
    >
      <TextAreaField
        label="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        error={error ?? undefined}
        maxLength={500}
      />
    </Dialog>
  );
}
