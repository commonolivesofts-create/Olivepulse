import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ScrollText, X } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDateTime } from '../../utils/format.js';
import { AuditChanges } from './AuditChanges.jsx';
import { actionLabel, actionTone } from './auditFormat.js';
import { fetchAudit, fetchAuditActions } from './auditApi.js';

const PAGE_SIZE = 25;
const loadActions = (signal) => fetchAuditActions(signal);

/** A YYYY-MM-DD date from the date picker → the start of that day in the viewer's time zone, as UTC. */
const startOfDay = (date) => (date ? new Date(`${date}T00:00:00`).toISOString() : undefined);
const startOfNextDay = (date) => {
  if (!date) return undefined;
  const day = new Date(`${date}T00:00:00`);
  day.setDate(day.getDate() + 1);
  return day.toISOString();
};

/** Append-only history of security and business actions (SEC-06). Admin only. */
export function AuditLogPage() {
  useDocumentTitle('Audit log');
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();

  const load = useCallback(
    (signal) => {
      const params = Object.fromEntries(new URLSearchParams(queryKey));
      return fetchAudit(
        {
          action: params.action,
          employeeId: params.employeeId,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          from: startOfDay(params.from),
          to: startOfNextDay(params.to),
          page: params.page,
          limit: PAGE_SIZE,
        },
        signal,
      );
    },
    [queryKey],
  );
  const { data: rows, meta, error, loading } = useApiData(load);
  const { data: actions } = useApiData(loadActions);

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

  const filtered = ['action', 'from', 'to', 'employeeId', 'resourceType', 'resourceId'].some((key) =>
    searchParams.get(key),
  );

  return (
    <>
      <PageHeader title="Audit log" description="Who did what, and when. Records can't be edited or deleted." />

      <Panel bodyClassName="">
        <div className="flex flex-col gap-3 border-b border-line p-3 sm:flex-row sm:items-end">
          <SelectField
            label="Action"
            className="sm:w-64"
            value={searchParams.get('action') ?? ''}
            onChange={(e) => update({ action: e.target.value })}
            placeholder="All actions"
            options={(actions ?? []).map((action) => ({ value: action, label: actionLabel(action) }))}
          />
          <TextField
            label="From"
            type="date"
            value={searchParams.get('from') ?? ''}
            onChange={(e) => update({ from: e.target.value })}
          />
          <TextField
            label="To"
            type="date"
            value={searchParams.get('to') ?? ''}
            onChange={(e) => update({ to: e.target.value })}
          />
          {filtered && (
            <Button
              variant="ghost"
              icon={X}
              onClick={() => setSearchParams(new URLSearchParams())}
              className="sm:ml-auto"
            >
              Clear filters
            </Button>
          )}
        </div>

        {['project', 'task'].includes(searchParams.get('resourceType')) && (
          <p className="border-b border-line bg-info-soft/50 px-4 py-2 text-[13px]">
            Showing one {searchParams.get('resourceType')}'s history only.
          </p>
        )}
        {searchParams.get('employeeId') && (
          <p className="border-b border-line bg-info-soft/50 px-4 py-2 text-[13px]">
            Showing one employee's history only.
          </p>
        )}
        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows && rows.length === 0 && (
          <EmptyState icon={ScrollText} title="No audit records">
            {filtered ? 'Nothing matches these filters.' : 'Actions will appear here as people use OlivePulse.'}
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <>
            <Table busy={loading} minWidth="min-w-200">
              <TableHead>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>What</Th>
                <Th>Record</Th>
                <Th>Details</Th>
              </TableHead>
              <TableBody>
                {rows.map((entry) => (
                  <Tr key={entry.id}>
                    <Td className="whitespace-nowrap text-ink-muted">{formatDateTime(entry.createdAt)}</Td>
                    <Td>
                      {entry.actor ? (
                        <span className="flex items-center gap-2">
                          <Avatar name={entry.actor.name ?? entry.actor.email} />
                          <span className="min-w-0">
                            <span className="block font-medium text-ink">{entry.actor.name ?? '—'}</span>
                            <span className="block truncate text-[12px] text-ink-muted">{entry.actor.email}</span>
                          </span>
                        </span>
                      ) : (
                        <span className="text-ink-muted">System / not signed in</span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={actionTone(entry.action)}>{actionLabel(entry.action)}</Badge>
                    </Td>
                    <Td>
                      {entry.resource.taskId ? (
                        <Link
                          to={`/tasks/${entry.resource.taskId}`}
                          className="font-medium text-ink hover:text-primary hover:underline"
                        >
                          {entry.resource.label}
                        </Link>
                      ) : entry.resource.projectId ? (
                        <Link
                          to={`/projects/${entry.resource.projectId}`}
                          className="font-medium text-ink hover:text-primary hover:underline"
                        >
                          {entry.resource.label}
                        </Link>
                      ) : entry.resource.employeeId ? (
                        <Link
                          to={`/employees/${entry.resource.employeeId}`}
                          className="font-medium text-ink hover:text-primary hover:underline"
                        >
                          {entry.resource.label}
                        </Link>
                      ) : (
                        <span className="text-ink">{entry.resource.label ?? entry.resource.type}</span>
                      )}
                    </Td>
                    <Td className="max-w-80">
                      <AuditChanges entry={entry} />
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
    </>
  );
}
