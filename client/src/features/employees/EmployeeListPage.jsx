import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Eye, Network, UserCheck, UserPlus, UserX, Users } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { useColumnVisibility } from '../../components/ui/columnVisibility.js';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterPill } from '../../components/ui/FilterPill.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { ColumnChooser, DensityToggle } from '../../components/ui/TableTools.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EmployeeStatusBadge, RoleBadge } from './EmployeeBadges.jsx';
import { StatusDialog } from './EmployeeDialogs.jsx';
import { fetchEmployee, listEmployees } from './employeesApi.js';
import { usePeopleFilter } from './usePeopleFilter.js';

// Until the workspace's entity is known nothing is shown (the request waits).
const waiting = () => new Promise(() => {});

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'ALL', label: 'All statuses' },
];
const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'ADMIN', label: 'Admin' },
  { value: 'HR_ADMIN', label: 'HR Admin' },
  { value: 'PAYROLL_ADMIN', label: 'Payroll Admin' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'EMPLOYEE', label: 'Employee' },
];
const PAGE_SIZE = 20;

/** Columns of the list; Name and Status are always shown (Grove, Stage 16E). */
const COLUMNS = [
  { key: 'name', label: 'Name', required: true },
  { key: 'code', label: 'Code' },
  { key: 'jobTitle', label: 'Job title' },
  { key: 'manager', label: 'Manager' },
  { key: 'role', label: 'Role' },
  { key: 'status', label: 'Status', required: true },
];
const labelOf = (options, value) => options.find((o) => o.value === value)?.label ?? value;

/** Filters live in the URL, so a filtered list can be bookmarked or opened from the home page. */
export function EmployeeListPage() {
  useDocumentTitle('Employees');
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();

  // Follows the workspace: Task Operations people, or the entity chosen in Attendance & HR (2026-12-02).
  const { filter, ready, entity } = usePeopleFilter();
  const filterKey = JSON.stringify(filter);
  const load = useCallback(
    (signal) =>
      ready
        ? listEmployees(
            { ...Object.fromEntries(new URLSearchParams(queryKey)), ...JSON.parse(filterKey), limit: PAGE_SIZE },
            signal,
          )
        : waiting(),
    [queryKey, ready, filterKey],
  );
  const { data: rows, meta, error, loading, reload } = useApiData(load);

  const update = useCallback(
    (changes) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '' || value == null) next.delete(key);
          else next.set(key, String(value));
        }
        // Any filter change goes back to page 1.
        if (!('page' in changes)) next.delete('page');
        return next;
      }),
    [setSearchParams],
  );
  const onSearch = useCallback((q) => update({ q }), [update]);
  const columns = useColumnVisibility('employees', COLUMNS);
  const [looking, setLooking] = useState(null);
  // Employees are never deleted: they are made inactive (and can be reactivated) right from the list (2026-12-02).
  const canChangeStatus = hasPermission('employees.change_status');
  const [statusFor, setStatusFor] = useState(null);
  const [flash, setFlash] = useState(null);
  const openStatus = async (row) => {
    setFlash(null);
    try {
      const { data } = await fetchEmployee(row.id);
      setStatusFor(data);
    } catch (err) {
      setFlash({ tone: 'error', message: err.message });
    }
  };

  const status = searchParams.get('status') ?? 'ACTIVE';
  const special = [
    searchParams.get('account') === 'INVITED' && 'Awaiting activation',
    searchParams.get('noManager') === 'true' && 'Without a manager',
  ].filter(Boolean);
  // The filters that are on, as removable pills (Active is the default, so it is not shown).
  const pills = [
    searchParams.get('q') && { label: 'Search', value: searchParams.get('q'), clear: { q: '' } },
    status !== 'ACTIVE' && { label: 'Status', value: labelOf(STATUS_OPTIONS, status), clear: { status: '' } },
    searchParams.get('role') && {
      label: 'Role',
      value: labelOf(ROLE_OPTIONS, searchParams.get('role')),
      clear: { role: '' },
    },
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title="Employees"
        description={
          entity
            ? `People of ${entity.name} that you are allowed to see.`
            : 'Task Operations people that you are allowed to see.'
        }
        actions={
          <>
            {hasPermission('employees.view_tree') && (
              <LinkButton to="/employees/tree" icon={Network}>
                Reporting tree
              </LinkButton>
            )}
            {hasPermission('employees.create') && (
              <LinkButton to="/employees/new" variant="ink" icon={UserPlus}>
                New employee
              </LinkButton>
            )}
          </>
        }
      />

      <Panel bodyClassName="">
        <FilterBar>
          <SearchInput
            value={searchParams.get('q') ?? ''}
            onChange={onSearch}
            placeholder="Search name, code or email…"
          />
          <FilterSelect
            label="Status"
            value={status}
            options={STATUS_OPTIONS}
            onChange={(value) => update({ status: value === 'ACTIVE' ? '' : value })}
          />
          <FilterSelect
            label="Role"
            value={searchParams.get('role') ?? ''}
            options={ROLE_OPTIONS}
            onChange={(role) => update({ role })}
          />
          <div className="col-span-2 flex flex-wrap items-center gap-2 sm:ml-auto">
            <DensityToggle />
            <ColumnChooser columns={COLUMNS} shown={columns.shown} onChange={columns.setShown} />
          </div>
        </FilterBar>

        {pills.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            {pills.map((pill) => (
              <FilterPill key={pill.label} label={pill.label} value={pill.value} onRemove={() => update(pill.clear)} />
            ))}
          </div>
        )}

        {special.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-b border-line bg-info-soft/50 px-4 py-2 text-small">
            <span>Showing: {special.join(', ')}</span>
            <TextButton onClick={() => update({ account: '', noManager: '' })}>Clear</TextButton>
          </div>
        )}

        {flash && (
          <Alert tone={flash.tone} className="m-3">
            {flash.message}
          </Alert>
        )}
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows && rows.length === 0 && (
          <EmptyState icon={Users} title="No employees found">
            Try a different search or filter.
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <>
            <EmployeeTable
              rows={rows}
              loading={loading}
              isShown={columns.isShown}
              onLook={setLooking}
              onStatus={canChangeStatus ? openStatus : null}
            />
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

      <QuickLook person={looking} onClose={() => setLooking(null)} />
      {statusFor && (
        <StatusDialog
          employee={statusFor}
          open
          onClose={() => setStatusFor(null)}
          onSaved={(_data, message) => {
            setStatusFor(null);
            setFlash({ tone: 'success', message });
            reload();
          }}
        />
      )}
    </>
  );
}

/**
 * A quick look at one person next to the list (Grove, Stage 16E): what the list already knows about them, and a
 * link to the full profile. No extra request.
 */
function QuickLook({ person, onClose }) {
  return (
    <Dialog
      drawer
      open={Boolean(person)}
      onClose={onClose}
      title={person?.displayName ?? ''}
      description={person ? [person.jobTitle, person.employeeCode].filter(Boolean).join(' · ') : ''}
      footer={
        person && (
          <LinkButton to={`/employees/${person.id}`} variant="primary">
            Open profile
          </LinkButton>
        )
      }
    >
      {person && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={person.displayName} size="lg" muted={person.status === 'INACTIVE'} />
            <div className="flex flex-wrap gap-1.5">
              <RoleBadge role={person.role} />
              <EmployeeStatusBadge status={person.status} accountStatus={person.accountStatus} />
            </div>
          </div>
          <DetailList
            items={[
              { label: 'Email', value: person.email },
              { label: 'Code', value: <CodeChip>{person.employeeCode}</CodeChip> },
              { label: 'Job title', value: person.jobTitle || '—' },
              { label: 'Manager', value: person.manager?.displayName ?? '—' },
            ]}
          />
        </div>
      )}
    </Dialog>
  );
}

function EmployeeTable({ rows, loading, isShown, onLook, onStatus }) {
  return (
    <Table stack busy={loading}>
      <TableHead>
        <Th>Name</Th>
        {isShown('code') && <Th>Code</Th>}
        {isShown('jobTitle') && <Th>Job title</Th>}
        {isShown('manager') && <Th>Manager</Th>}
        {isShown('role') && <Th>Role</Th>}
        <Th>Status</Th>
        <Th>
          <span className="sr-only">Actions</span>
        </Th>
      </TableHead>
      <TableBody>
        {rows.map((row) => (
          <Tr key={row.id}>
            <Td>
              <span className="flex items-center gap-2.5">
                <Avatar name={row.displayName} muted={row.status === 'INACTIVE'} />
                <span className="min-w-0">
                  <Link to={`/employees/${row.id}`} className="font-medium text-ink hover:text-primary hover:underline">
                    {row.displayName}
                  </Link>
                  <span className="block truncate text-caption text-ink-muted">{row.email}</span>
                </span>
              </span>
            </Td>
            {isShown('code') && (
              <Td>
                <CodeChip>{row.employeeCode}</CodeChip>
              </Td>
            )}
            {isShown('jobTitle') && <Td className="text-ink-muted">{row.jobTitle || '—'}</Td>}
            {isShown('manager') && <Td className="text-ink-muted">{row.manager?.displayName ?? '—'}</Td>}
            {isShown('role') && (
              <Td>
                <RoleBadge role={row.role} />
              </Td>
            )}
            <Td>
              <EmployeeStatusBadge status={row.status} accountStatus={row.accountStatus} />
            </Td>
            <Td className="text-right">
              <span className="inline-flex items-center gap-1">
                <Button
                  variant="ghost"
                  icon={Eye}
                  iconOnly
                  label={`Quick look: ${row.displayName}`}
                  onClick={() => onLook(row)}
                />
                {onStatus && (
                  <Button
                    variant="ghost"
                    icon={row.status === 'ACTIVE' ? UserX : UserCheck}
                    iconOnly
                    label={`${row.status === 'ACTIVE' ? 'Make inactive' : 'Reactivate'}: ${row.displayName}`}
                    onClick={() => onStatus(row)}
                  />
                )}
              </span>
            </Td>
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}
