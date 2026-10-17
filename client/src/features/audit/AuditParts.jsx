import { Link } from 'react-router';
import { Avatar } from '../../components/ui/Avatar.jsx';

/** Who did it: name and email, or "System / not signed in". Used by the audit log and the activity report. */
export function AuditActor({ actor }) {
  if (!actor) return <span className="text-ink-muted">System / not signed in</span>;
  return (
    <span className="flex items-center gap-2">
      <Avatar name={actor.name ?? actor.email} />
      <span className="min-w-0">
        <span className="block font-medium text-ink">{actor.name ?? '—'}</span>
        <span className="block truncate text-caption text-ink-muted">{actor.email}</span>
      </span>
    </span>
  );
}

/** The record an audit entry is about, linked to its page when there is one. */
export function AuditRecord({ resource }) {
  let to = null;
  if (resource.taskId) to = `/tasks/${resource.taskId}`;
  else if (resource.projectId) to = `/projects/${resource.projectId}`;
  else if (resource.employeeId) to = `/employees/${resource.employeeId}`;
  if (!to) return <span className="text-ink">{resource.label ?? resource.type}</span>;
  return (
    <Link to={to} className="font-medium text-ink hover:text-primary hover:underline">
      {resource.label}
    </Link>
  );
}
