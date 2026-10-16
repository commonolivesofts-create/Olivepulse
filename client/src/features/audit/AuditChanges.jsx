import { describeChanges } from './auditFormat.js';

/** Old → new values of one audit entry, plus the reason if one was given. */
export function AuditChanges({ entry }) {
  const changes = describeChanges(entry);
  if (changes.length === 0 && !entry.reason) return <span className="text-ink-muted">—</span>;

  return (
    <dl className="flex flex-col gap-0.5 text-[13px]">
      {changes.map((change) => (
        <div key={change.field} className="flex flex-wrap gap-x-1.5">
          <dt className="text-ink-muted">{change.field}:</dt>
          <dd className="break-all text-ink">
            {change.from !== null && change.to !== null ? (
              <>
                <span className="text-ink-muted line-through">{change.from}</span> → {change.to}
              </>
            ) : (
              (change.to ?? change.from)
            )}
          </dd>
        </div>
      ))}
      {entry.reason && (
        <div className="flex flex-wrap gap-x-1.5">
          <dt className="text-ink-muted">Reason:</dt>
          <dd className="text-ink">{entry.reason}</dd>
        </div>
      )}
    </dl>
  );
}
