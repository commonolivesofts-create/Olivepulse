import { useMemo, useState } from 'react';
import { FileSpreadsheet, TableProperties } from '../../components/ui/symbols.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { CodeChip, SortTh, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { formatDate, formatMoney } from '../../utils/format.js';
import { Pane } from './Board.jsx';

/**
 * Dashboard report card (2026-12-01): every employee of the selected entity for the chosen month (current month by
 * default) — working days, present days, absent days, leave and the deduction for absence. Present and absent open
 * the dates in a pop-up. Same counting as the attendance summary; the deduction is the payroll loss of pay for
 * absence (shown to payroll users only).
 */

const days = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
const KIND = {
  present: { title: 'Present days', tone: 'success' },
  absent: { title: 'Absent days', tone: 'danger' },
  leave: { title: 'Leave days', tone: 'info' },
};

export function EmployeeMonthReport({ data, period, periodOptions, onPeriod }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ sort: 'absent', order: 'desc' });
  const [popup, setPopup] = useState(null); // { employeeId, kind }
  const showDeduction = data.perEmployee.some((r) => r.absenceDeduction !== null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.perEmployee
      .map((r) => ({ ...r, ...data.employees[r.employeeId] }))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.employeeCode.toLowerCase().includes(q));
    const dir = sort.order === 'asc' ? 1 : -1;
    return list.sort((a, b) =>
      sort.sort === 'name' ? a.name.localeCompare(b.name) * dir : ((a[sort.sort] ?? 0) - (b[sort.sort] ?? 0)) * dir,
    );
  }, [data, query, sort]);

  const total = rows.reduce(
    (t, r) => ({
      workingDays: t.workingDays + r.workingDays,
      present: t.present + r.present,
      absent: t.absent + r.absent,
      leave: t.leave + r.leave,
      absenceDeduction: t.absenceDeduction + (r.absenceDeduction ?? 0),
    }),
    { workingDays: 0, present: 0, absent: 0, leave: 0, absenceDeduction: 0 },
  );
  const onSort = (column, order) => setSort({ sort: column, order });
  const sortTh = (column, label, firstOrder = 'desc') => (
    <SortTh column={column} sort={sort.sort} order={sort.order} onSort={onSort} firstOrder={firstOrder}>
      {label}
    </SortTh>
  );
  const count = (r, kind) => (
    <button
      type="button"
      disabled={r[kind] === 0}
      onClick={() => setPopup({ employeeId: r.employeeId, kind })}
      aria-label={`${KIND[kind].title} of ${r.name}: ${days(r[kind])}, show dates`}
      className={`rounded-full px-2 py-0.5 font-mono font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-default ${
        r[kind] === 0
          ? 'text-ink-muted'
          : kind === 'absent'
            ? 'bg-danger-soft text-danger-text hover:bg-danger-tint'
            : 'bg-success-soft text-success-text hover:brightness-95'
      }`}
    >
      {days(r[kind])}
    </button>
  );

  return (
    <Pane
      title="Employee attendance"
      description={`${data.entity.name} · ${rows.length} of ${data.perEmployee.length} people · counted to ${formatDate(data.countedTo)}`}
      icon={TableProperties}
      bodyClassName="px-4 pb-4"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect label="Month" value={period} onChange={onPeriod} options={periodOptions} />
          <LinkButton to="/hrms/summary-reports/attendance-summary" icon={FileSpreadsheet}>
            Full report
          </LinkButton>
        </div>
      }
    >
      <div className="mb-2 max-w-xs">
        <SearchInput value={query} onChange={setQuery} label="Search employees" placeholder="Search name or code…" />
      </div>
      <Table maxHeight="max-h-[28rem]" minWidth="min-w-[40rem]">
        <TableHead>
          <Th>Sr</Th>
          {sortTh('name', 'Employee', 'asc')}
          {sortTh('workingDays', 'Total days')}
          {sortTh('present', 'Present')}
          {sortTh('absent', 'Absent')}
          {sortTh('leave', 'Leave')}
          {showDeduction && sortTh('absenceDeduction', 'Deduction')}
        </TableHead>
        <TableBody>
          {rows.map((r, i) => (
            <Tr key={r.employeeId}>
              <Td className="font-mono text-ink-muted tabular-nums">{i + 1}</Td>
              <Td>
                {r.name} <CodeChip>{r.employeeCode}</CodeChip>
              </Td>
              <Td className="font-mono tabular-nums">{days(r.workingDays)}</Td>
              <Td>{count(r, 'present')}</Td>
              <Td>{count(r, 'absent')}</Td>
              <Td>{r.leave ? count(r, 'leave') : <span className="font-mono text-ink-muted">0</span>}</Td>
              {showDeduction && (
                <Td className="font-mono tabular-nums">{r.absenceDeduction ? formatMoney(r.absenceDeduction) : '—'}</Td>
              )}
            </Tr>
          ))}
          {rows.length > 0 && (
            <Tr>
              <Td />
              <Td className="font-semibold">Total</Td>
              <Td className="font-mono font-semibold tabular-nums">{days(total.workingDays)}</Td>
              <Td className="font-mono font-semibold tabular-nums">{days(total.present)}</Td>
              <Td className="font-mono font-semibold tabular-nums">{days(total.absent)}</Td>
              <Td className="font-mono font-semibold tabular-nums">{days(total.leave)}</Td>
              {showDeduction && (
                <Td className="font-mono font-semibold tabular-nums">{formatMoney(total.absenceDeduction)}</Td>
              )}
            </Tr>
          )}
        </TableBody>
      </Table>
      {rows.length === 0 && <p className="py-3 text-small text-ink-muted">No employees match.</p>}
      {showDeduction && (
        <p className="mt-2 text-caption text-ink-muted">
          Deduction = loss of pay for absence from payroll (
          {data.deductions?.basis === 'FINAL' ? 'approved payroll' : 'estimate until payroll is approved'}).
        </p>
      )}
      {popup && <DatesPopup data={data} popup={popup} onClose={() => setPopup(null)} />}
    </Pane>
  );
}

/** The dates one person was present / absent / on leave this month. */
function DatesPopup({ data, popup, onClose }) {
  const person = data.employees[popup.employeeId];
  const k = KIND[popup.kind];
  const dates = data.byDate.filter((d) => d[popup.kind].includes(popup.employeeId)).map((d) => d.date);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${k.title} · ${person.name}`}
      description={`${person.employeeCode} · ${dates.length} date(s) · ${data.entity.name}`}
    >
      {dates.length === 0 ? (
        <p className="text-small text-ink-muted">No dates.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {dates.map((date) => (
            <li
              key={date}
              className="flex items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-1.5 text-small"
            >
              <span className="text-ink-muted">{weekday.format(new Date(`${date}T00:00:00Z`))}</span>
              <span className="font-medium text-ink tabular-nums">{formatDate(date)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        <Badge tone={k.tone}>{dates.length} day(s)</Badge>
      </div>
    </Dialog>
  );
}
