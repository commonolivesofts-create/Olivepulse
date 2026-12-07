import { History } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { priority } from '../projects/projectLabels.js';
import { TaskStatusBadge } from './TaskBadges.jsx';
import { formatDue, formatMinutes } from './taskLabels.js';

const FIELD_LABELS = {
  title: 'Title',
  description: 'Details',
  project: 'Project',
  priority: 'Priority',
  startOn: 'Start date',
  dueAt: 'Due',
  estimatedMinutes: 'Estimate',
};
const SHOW = {
  project: (v) => v ?? 'No project',
  priority: (v) => priority(v).label,
  dueAt: (v) => formatDue(v),
  estimatedMinutes: (v) => formatMinutes(v),
  startOn: (v) => formatDate(v),
};
const show = (field, value) => (SHOW[field] ? SHOW[field](value) : (value ?? '—'));

/** The list of fields an edit changed, old → new (long details text is only named). */
function EditedFields({ item }) {
  const fields = Object.keys({ ...item.oldValue, ...item.newValue });
  return (
    <dl className="flex flex-col gap-0.5 text-small">
      {fields.map((field) => (
        <div key={field} className="flex flex-wrap gap-x-1.5">
          <dt className="text-ink-muted">{FIELD_LABELS[field] ?? field}:</dt>
          <dd className="break-words text-ink">
            {field === 'description' ? (
              'updated'
            ) : (
              <>
                <span className="text-ink-muted line-through">{show(field, item.oldValue?.[field])}</span> →{' '}
                {show(field, item.newValue?.[field])}
              </>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Describe({ item }) {
  switch (item.type) {
    case 'created':
      return <p className="text-ink">Created the task</p>;
    case 'assignment':
      return (
        <p className="text-ink">
          {item.from ? `Reassigned from ${item.from} to ${item.to}` : `Assigned to ${item.to}`}
        </p>
      );
    case 'status':
      return (
        <div className="flex flex-col gap-1">
          <p className="flex flex-wrap items-center gap-1.5 text-ink">
            <TaskStatusBadge status={item.from} /> → <TaskStatusBadge status={item.to} />
          </p>
          {item.reason && <p className="text-small text-ink-muted">“{item.reason}”</p>}
        </div>
      );
    case 'file_added':
      return <p className="break-words text-ink">Added the file {item.newValue?.file}</p>;
    case 'file_removed':
      return (
        <div className="flex flex-col gap-1">
          <p className="break-words text-ink">Removed the file {item.oldValue?.file}</p>
          {item.reason && <p className="text-small text-ink-muted">“{item.reason}”</p>}
        </div>
      );
    default:
      return <EditedFields item={item} />;
  }
}

const TYPE_LABELS = {
  created: 'Created',
  assignment: 'Assignment',
  status: 'Status',
  updated: 'Edited',
  file_added: 'File',
  file_removed: 'File',
};

/**
 * Everything that happened to a task, newest first (TSK-003/004): creation, edits, assignments, status moves and
 * files added or removed (D-110).
 * @param {{ load: (signal: AbortSignal) => Promise<object>, className?: string }} props  `load` must be stable.
 */
export function TaskActivity({ load, className = '' }) {
  const { data: items, error, loading } = useApiData(load);

  return (
    <Panel title="Activity" icon={History} className={className}>
      {loading && !items && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {items?.length > 0 && (
        <ol className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[11rem_1fr] sm:gap-4">
              <div>
                <Badge tone={item.type === 'status' ? 'info' : 'neutral'}>{TYPE_LABELS[item.type]}</Badge>
                <p className="mt-1 text-caption text-ink-muted">
                  {formatDateTime(item.at)}
                  {item.actor ? ` · ${item.actor}` : ''}
                </p>
              </div>
              <Describe item={item} />
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
