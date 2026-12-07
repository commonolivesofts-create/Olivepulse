import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { LogOut, MonitorSmartphone } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { fetchAllSessions, revokeAnySession } from './adminApi.js';

const PAGE_SIZE = 25;

/** Everyone's signed-in devices; an Admin can sign any of them out (sessions.manage). */
export function SessionsAdminPage() {
  useDocumentTitle('All sessions');
  const { logout } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const page = Number(searchParams.get('page') ?? 1);
  const load = useCallback((signal) => fetchAllSessions({ q, page, limit: PAGE_SIZE }, signal), [q, page]);
  const { data: rows, meta, error, loading, reload } = useApiData(load);
  const [busyId, setBusyId] = useState(null);
  const [result, setResult] = useState(null);

  const onSearch = useCallback((value) => setSearchParams(value ? { q: value } : {}), [setSearchParams]);

  const signOut = async (session) => {
    setBusyId(session.id);
    setResult(null);
    try {
      const { data } = await revokeAnySession(session.id);
      if (data.current) {
        await logout();
        return;
      }
      setResult({
        tone: 'success',
        message: `${session.employee.displayName} was signed out on ${session.deviceLabel}.`,
      });
      reload();
    } catch (err) {
      setResult({ tone: 'error', message: err.message });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader title="All sessions" description="Devices where people are signed in right now." />
      {result && (
        <Alert tone={result.tone} className="mb-4">
          {result.message}
        </Alert>
      )}
      <Panel bodyClassName="">
        <FilterBar>
          <SearchInput value={q} onChange={onSearch} placeholder="Search name, code or email…" />
        </FilterBar>
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows && rows.length === 0 && (
          <EmptyState icon={MonitorSmartphone} title="No active sessions">
            {q ? 'Nobody matching this search is signed in.' : 'Nobody is signed in right now.'}
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <>
            <Table stack busy={loading}>
              <TableHead>
                <Th>Person</Th>
                <Th>Device</Th>
                <Th>Signed in</Th>
                <Th>Last active</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </TableHead>
              <TableBody>
                {rows.map((session) => (
                  <Tr key={session.id}>
                    <Td>
                      <span className="flex items-center gap-2.5">
                        <Avatar name={session.employee.displayName} />
                        <span className="min-w-0">
                          <Link
                            to={`/employees/${session.employee.id}`}
                            className="font-medium text-ink hover:text-primary hover:underline"
                          >
                            {session.employee.displayName}
                          </Link>
                          <span className="block truncate text-caption text-ink-muted">{session.user.email}</span>
                        </span>
                      </span>
                    </Td>
                    <Td>
                      <span className="flex items-center gap-2">
                        {session.deviceLabel}
                        {session.current && <Badge tone="primary">This device</Badge>}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(session.createdAt)}</Td>
                    <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(session.lastSeenAt)}</Td>
                    <Td className="text-right">
                      <Button
                        variant={session.current ? 'secondary' : 'danger'}
                        icon={LogOut}
                        loading={busyId === session.id}
                        onClick={() => signOut(session)}
                      >
                        Sign out
                      </Button>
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
                onPageChange={(next) => setSearchParams(q ? { q, page: next } : { page: next })}
              />
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
