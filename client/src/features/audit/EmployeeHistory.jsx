import { useCallback } from 'react';
import { FileClock } from 'lucide-react';
import { Badge } from '../../components/ui/Badge.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { AuditChanges } from './AuditChanges.jsx';
import { actionLabel, actionTone } from './auditFormat.js';
import { fetchEmployeeAudit } from './auditApi.js';

const LATEST = 5;

/** The latest audit entries about one employee (their record and their login), with a link to the full list. */
export function EmployeeHistory({ employeeId, className = '' }) {
  const load = useCallback((signal) => fetchEmployeeAudit(employeeId, { limit: LATEST }, signal), [employeeId]);
  const { data: entries, meta, error, loading } = useApiData(load);

  return (
    <Panel
      title="History"
      description={meta ? `Latest ${Math.min(LATEST, meta.total)} of ${meta.total}` : undefined}
      icon={FileClock}
      className={className}
      actions={
        meta?.total > LATEST && (
          <LinkButton to={`/admin/audit?employeeId=${employeeId}`} icon={FileClock}>
            View full history
          </LinkButton>
        )
      }
    >
      {loading && !entries && <Spinner />}
      {error && <p className="text-danger-text">{error.message}</p>}
      {entries?.length === 0 && <p className="text-ink-muted">No recorded changes yet.</p>}
      {entries?.length > 0 && (
        <ol className="divide-y divide-line">
          {entries.map((entry) => (
            <li key={entry.id} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <div>
                <Badge tone={actionTone(entry.action)}>{actionLabel(entry.action)}</Badge>
                <p className="mt-1 text-[12px] text-ink-muted">
                  {formatDateTime(entry.createdAt)}
                  {entry.actor?.name ? ` · ${entry.actor.name}` : ''}
                </p>
              </div>
              <AuditChanges entry={entry} />
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
