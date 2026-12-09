import { useCallback } from 'react';
import { Alert } from '../../../components/ui/Alert.jsx';
import { HeroKpiRow, HeroStat } from '../../../components/ui/HeroStat.jsx';
import { KpiCard, KpiGrid } from '../../../components/ui/KpiCard.jsx';
import { LinkButton } from '../../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { greetingFor } from '../../../components/ui/greeting.js';
import { useApiData } from '../../../hooks/useApiData.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { apiRequest } from '../../../services/apiClient.js';
import { useAuth } from '../../auth/authContext.js';
import { WaitingForApproval } from '../HomeSections.jsx';
import { useDashboard } from '../useDashboard.js';
import { useTaskList } from '../overview/overviewData.js';
import { RecentTasks } from '../overview/TaskWidgets.jsx';
import { onTimeRate } from './taskDashboardData.js';
import { BoardSnapshot, ProjectsCard, Throughput, Workload } from './TaskDashboardParts.jsx';

/*
 * Stage 21B — the Task Operations dashboard after the v2 mockup (plan: docs/architecture/stage-21-plan.md):
 *   Open tasks (hero) + Due this week, Overdue, On-time completion · Throughput + Workload · Board snapshot +
 *   Projects · Waiting for your approval (D-127) · Recent tasks (kept from before).
 * Real data only: /reports/dashboard (tasks, projects, throughput), /tasks?due=next7, /tasks/board,
 * /reports/team-capacity.
 */

const dayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const STACK2 = 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const skip = () => Promise.resolve({ data: null });

export function TaskDashboard() {
  useDocumentTitle('Task Operations');
  const { me, hasPermission } = useAuth();
  const teamTasks = hasPermission('reports.view') && me.role.dataScope !== 'SELF';
  const canTasks = hasPermission('tasks.view');
  const report = useDashboard(teamTasks);
  const dueSoon = useTaskList({ view: 'all', status: 'open', due: 'next7', limit: 100 }, canTasks);
  const loadBoard = useCallback(
    (signal) => (teamTasks ? apiRequest('/tasks/board?view=all', { signal }) : skip()),
    [teamTasks],
  );
  const board = useApiData(loadBoard);
  const loadCapacity = useCallback(
    (signal) => (teamTasks ? apiRequest('/reports/team-capacity?limit=100', { signal }) : skip()),
    [teamTasks],
  );
  const capacity = useApiData(loadCapacity);

  const r = report.data;
  const tasks = r?.tasks ?? null;
  const by = tasks?.byStatus ?? {};
  const due = dueSoon.meta?.total ?? null;
  const dueProjects = new Set((dueSoon.data ?? []).map((t) => t.project?.id).filter(Boolean)).size;
  const onTime = onTimeRate(r?.throughput ?? []);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`Task Operations · ${dayLong.format(new Date())}`}
        title={`${greetingFor(new Date().getHours())}, ${me.employee.displayName.split(' ')[0]}`}
        scope={teamTasks ? (r?.projects ? plural(r.projects.total, 'active project') : 'Your team') : 'Your tasks'}
        actions={
          hasPermission('tasks.create') && (
            <LinkButton to="/tasks/new" variant="ink" icon="add">
              New task
            </LinkButton>
          )
        }
      />
      {report.error && <Alert tone="error">{report.error.message}</Alert>}

      {teamTasks ? (
        <HeroKpiRow>
          <HeroStat
            label="Open tasks"
            chip={r?.projects ? plural(r.projects.total, 'project') : undefined}
            value={tasks ? tasks.open : null}
            to="/tasks"
            parts={
              tasks
                ? [
                    { key: 'todo', label: 'To do', value: by.TODO ?? 0 },
                    { key: 'progress', label: 'In progress', value: by.IN_PROGRESS ?? 0 },
                    { key: 'review', label: 'Review', value: by.IN_REVIEW ?? 0 },
                    { key: 'blocked', label: 'Blocked', value: by.BLOCKED ?? 0 },
                  ]
                : []
            }
          />
          <KpiCard
            className="op-up"
            label="Due this week"
            value={due}
            icon="event_upcoming"
            tone="brand"
            to="/tasks?due=next7"
            hint={due ? `Across ${plural(dueProjects, 'project')}` : 'Nothing due in the next 7 days'}
          />
          <KpiCard
            className="op-up"
            label="Overdue"
            value={tasks ? tasks.overdue : null}
            icon="running_with_errors"
            tone="danger"
            to="/tasks?due=overdue"
            hint={by.BLOCKED ? `${by.BLOCKED} blocked` : 'Open tasks past their due date'}
          />
          <KpiCard
            className="op-up"
            label="On-time completion"
            value={r ? onTime.rate : null}
            suffix="%"
            icon="verified"
            tone="success"
            to="/reports/tasks"
            hint={
              onTime.withDue
                ? `Last 4 weeks · ${onTime.onTime} of ${onTime.withDue} on time`
                : 'No due tasks finished yet'
            }
            delta={
              onTime.change === null
                ? undefined
                : { value: onTime.change, unit: ' pts', label: 'vs the 4 weeks before' }
            }
          />
        </HeroKpiRow>
      ) : (
        canTasks && (
          <KpiGrid>
            <KpiCard
              label="Due in 7 days"
              value={due}
              icon="schedule"
              tone="warning"
              to="/tasks?due=next7"
              hint="Open tasks with a deadline this week"
            />
          </KpiGrid>
        )
      )}

      {/* D-127: approvers find tasks waiting for them on Home (only when there are some). */}
      {canTasks && <WaitingForApproval />}

      {teamTasks && (
        <div className={STACK2}>
          <Throughput weeks={r?.throughput} loading={report.loading} />
          <Workload rows={capacity.data?.rows} loading={capacity.loading} />
        </div>
      )}
      {teamTasks && (
        <div className={STACK2}>
          <BoardSnapshot board={board.data} loading={board.loading} />
          <ProjectsCard projects={r?.projects} loading={report.loading} />
        </div>
      )}

      {canTasks && <RecentTasks enabled={canTasks} />}
    </div>
  );
}
