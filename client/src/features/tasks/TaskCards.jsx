import { Link } from 'react-router';
import { LayoutGrid, Table2 } from '../../components/ui/symbols.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { CodeChip } from '../../components/ui/Table.jsx';
import { Tag } from '../../components/ui/Tag.jsx';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { OverdueBadge, TaskStatusBadge } from './TaskBadges.jsx';
import { approvalLine, formatDue } from './taskLabels.js';

/** The Cards / Table switch above a task list. */
export function TaskLayoutSwitch({ value, onChange }) {
  return (
    <Segmented
      label="Show tasks as"
      value={value}
      onChange={onChange}
      options={[
        { value: 'cards', label: 'Cards', icon: LayoutGrid },
        { value: 'table', label: 'Table', icon: Table2 },
      ]}
    />
  );
}

/**
 * Tasks as cards: the same rows, fields and links as TaskTable, for the Cards / Table switch. The title is the
 * link and the whole card is its click target; the focus ring goes round the card.
 * @param {{ rows: object[], busy?: boolean, showAssignee?: boolean, showProject?: boolean }} props
 */
export function TaskCards({ rows, busy = false, showAssignee = true, showProject = true }) {
  return (
    <ul
      aria-busy={busy || undefined}
      className={`grid grid-cols-1 gap-3 p-3 transition-opacity sm:grid-cols-2 xl:grid-cols-3 ${busy ? 'opacity-60' : ''}`}
    >
      {rows.map((task) => (
        <li key={task.id}>
          <article className="relative flex h-full flex-col gap-3 rounded-[16px] border border-line bg-surface p-4 shadow-[0_14px_34px_-22px_var(--color-glass-shadow)] transition-[border-color,transform] hover:-translate-y-px hover:border-line-strong motion-reduce:hover:translate-y-0 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-primary">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CodeChip>{task.taskNo}</CodeChip>
              {showProject && task.project && <Tag>{task.project.projectCode}</Tag>}
            </div>
            <h3 className="text-heading leading-snug font-semibold text-ink">
              <Link
                to={`/tasks/${task.id}`}
                className="after:absolute after:inset-0 after:rounded-xl hover:text-primary focus-visible:outline-none"
              >
                {task.title}
              </Link>
            </h3>
            {approvalLine(task) && <p className="-mt-2 text-caption text-ink-muted">{approvalLine(task)}</p>}
            <div className="flex flex-wrap items-center gap-1.5">
              <TaskStatusBadge status={task.status} />
              <PriorityBadge value={task.priority} />
              {task.overdue && <OverdueBadge />}
            </div>
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 text-small">
              {showAssignee ? (
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={task.assignee?.displayName} muted={task.assignee?.status === 'INACTIVE'} />
                  <span className="truncate text-ink">{task.assignee?.displayName ?? '—'}</span>
                </span>
              ) : (
                <span />
              )}
              <span className="shrink-0 font-mono text-caption text-ink-muted">
                <span className="sr-only">Due </span>
                {formatDue(task.dueAt)}
              </span>
            </div>
          </article>
        </li>
      ))}
    </ul>
  );
}
