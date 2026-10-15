import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Network, UserPlus, Users } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { EmployeeStatusBadge, RoleBadge } from './EmployeeBadges.jsx';
import { listEmployees } from './employeesApi.js';

const STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'ALL', label: 'All statuses' },
];
const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  { value: 'ADMIN', label: 'Admin' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'EMPLOYEE', label: 'Employee' },
];
const PAGE_SIZE = 20;

/** Filters live in the URL, so a filtered list can be bookmarked or opened from the home page. */
export function EmployeeListPage() {
  useDocumentTitle('Employees');
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();

  const load = useCallback(
    (signal) => listEmployees({ ...Object.fromEntries(new URLSearchParams(queryKey)), limit: PAGE_SIZE }, signal),
    [queryKey],
  );
  const { data: rows, meta, error, loading } = useApiData(load);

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

  const status = searchParams.get('status') ?? 'ACTIVE';
  const special = [
    searchParams.get('account') === 'INVITED' && 'Awaiting activation',
    searchParams.get('noManager') === 'true' && 'Without a manager',
  ].filter(Boolean);

  return (
    <>
      <PageHeader
        title="Employees"
        description="People in OlivePulse that you are allowed to see."
        actions={
          <>
            {hasPermission('employees.view_tree') && (
              <LinkButton to="/employees/tree" icon={Network}>
                Reporting tree
              </LinkButton>
            )}
            {hasPermission('employees.create') && (
              <LinkButton to="/employees/new" variant="primary" icon={UserPlus}>
                New employee
              </LinkButton>
            )}
          </>
        }
      />

      <Panel bodyClassName="">
        <div className="flex flex-col gap-2 border-b border-line p-3 sm:flex-row">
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
        </div>

        {special.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-b border-line bg-info-soft/50 px-4 py-2 text-[13px]">
            <span>Showing: {special.join(', ')}</span>
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => update({ account: '', noManager: '' })}
            >
              Clear
            </button>
          </div>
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
            <EmployeeTable rows={rows} loading={loading} />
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
    </>
  );
}

function EmployeeTable({ rows, loading }) {
  return (
    <div className={`overflow-x-auto ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
      <table className="w-full min-w-160 text-left">
        <thead className="bg-surface-alt text-[12px] tracking-wide text-ink-muted uppercase">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              Name
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Job title
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Manager
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Role
            </th>
            <th scope="col" className="px-4 py-2 font-medium">
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-surface-alt/60">
              <td className="px-4 py-2.5">
                <Link to={`/employees/${row.id}`} className="font-medium text-ink hover:text-primary hover:underline">
                  {row.displayName}
                </Link>
                <p className="text-[12px] text-ink-muted">
                  {row.employeeCode} · {row.email}
                </p>
              </td>
              <td className="px-4 py-2.5 text-ink-muted">{row.jobTitle || '—'}</td>
              <td className="px-4 py-2.5 text-ink-muted">{row.manager?.displayName ?? '—'}</td>
              <td className="px-4 py-2.5">
                <RoleBadge role={row.role} />
              </td>
              <td className="px-4 py-2.5">
                <EmployeeStatusBadge status={row.status} accountStatus={row.accountStatus} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
