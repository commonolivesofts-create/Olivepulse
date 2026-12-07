import { Link } from 'react-router';
import { ListPlus } from '../../components/ui/symbols.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { useAuth } from '../auth/authContext.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { OverdueBadge, TaskStatusBadge } from './TaskBadges.jsx';
import { approvalLine, formatDue } from './taskLabels.js';

/** Rows of tasks: title with number and project, assignee, status, priority and due date. */
export function TaskTable({ rows, busy, showAssignee = true, showProject = true }) {
  return (
    <Table stack busy={busy}>
      <TableHead>
        <Th>Task</Th>
        {showAssignee && <Th>Assignee</Th>}
        <Th>Status</Th>
        <Th>Priority</Th>
        <Th>Due</Th>
      </TableHead>
      <TableBody>
        {rows.map((task) => (
          <Tr key={task.id}>
            <Td>
              <Link to={`/tasks/${task.id}`} className="font-medium text-ink hover:text-primary hover:underline">
                {task.title}
              </Link>
              <span className="mt-0.5 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
                <CodeChip>{task.taskNo}</CodeChip>
                {showProject && task.project && <span>{task.project.projectCode}</span>}
                {approvalLine(task) && <span>{approvalLine(task)}</span>}
              </span>
            </Td>
            {showAssignee && (
              <Td>
                <span className="flex items-center gap-2">
                  <Avatar name={task.assignee?.displayName} muted={task.assignee?.status === 'INACTIVE'} />
                  <span className="text-ink">{task.assignee?.displayName ?? '—'}</span>
                </span>
              </Td>
            )}
            <Td>
              <TaskStatusBadge status={task.status} />
            </Td>
            <Td>
              <PriorityBadge value={task.priority} />
            </Td>
            <Td className="whitespace-nowrap text-ink-muted">
              <span className="flex items-center gap-2">
                {formatDue(task.dueAt)}
                {task.overdue && <OverdueBadge />}
              </span>
            </Td>
          </Tr>
        ))}
      </TableBody>
    </Table>
  );
}

/** "Tasks" header with the New task button and the tabs between the task pages. */
export function TasksHeader() {
  const { me, hasPermission } = useAuth();
  const seesOthers = me.role.dataScope !== 'SELF';
  return (
    <>
      <PageHeader
        title="Tasks"
        actions={
          hasPermission('tasks.create') && (
            <LinkButton to="/tasks/new" variant="ink" icon={ListPlus}>
              New task
            </LinkButton>
          )
        }
      />
      <Tabs
        label="Task views"
        className="mb-3"
        items={[
          { to: '/tasks/mine', label: 'My tasks' },
          ...(seesOthers
            ? [
                { to: '/tasks/team', label: 'Team tasks' },
                { to: '/tasks', label: 'All tasks' },
                { to: '/tasks/approvals', label: 'Waiting for approval' },
              ]
            : []),
          { to: '/tasks/board', label: 'Board' },
        ]}
      />
    </>
  );
}
