import { NotebookPen } from 'lucide-react';
import { Panel } from '../../components/ui/Panel.jsx';
import { useAuth } from '../auth/authContext.js';
import { WorkspaceSwitcher } from '../../components/layout/WorkspaceSwitcher.jsx';
import { useAppPanel } from '../../components/layout/useAppPanel.js';
import { useNav } from '../../components/layout/useNav.js';
import { Greeting, HrDashboard, TasksDashboard } from './AdminDashboard.jsx';
import { Board } from './Board.jsx';
import { MyWorkCard, ProjectsCard, PulseCard } from './HomeSections.jsx';
import { useHomeData } from './homeData.js';
import { Rhythm, TodayUpdate } from './TodayParts.jsx';

/**
 * Role-based home page (spec 6.1, D-86). Stage 18D:
 *  - People who oversee others' work (team task reports) or attendance (attendance.view_team) get the admin
 *    workspace: Task Operations or Attendance & HR (AdminDashboard.jsx). Someone with both follows the
 *    [ Task Operations | Attendance & HR ] switch — in the header for Admins, on this page for everyone else — and
 *    switching here swaps the dashboard without leaving the page.
 *  - Everyone else gets their own day and work (rebuilt as the unified user panel in Stage 18E).
 * Real data only (D-11); every number links to the list or report it counts.
 */
export function HomePage() {
  const { me, hasPermission } = useAuth();
  const { app, all, canSwitchApp } = useNav();
  const panel = useAppPanel();
  const canHr = hasPermission('attendance.view_team');
  const teamTasks = hasPermission('reports.view') && me.role.dataScope !== 'SELF';
  const canSubmit = hasPermission('daily_reports.submit_own');

  let mode = null;
  if (teamTasks && canHr) mode = panel === 'hrms' ? 'hrms' : 'tasks';
  else if (teamTasks) mode = 'tasks';
  else if (canHr) mode = 'hrms';

  if (!mode) return <EmployeeHome />;

  // The switch on this page for people with both dashboards who have no switch in the header.
  const actions = teamTasks && canHr && !canSwitchApp ? <WorkspaceSwitcher app={app} all={all} /> : null;
  return (
    <>
      {mode === 'tasks' ? <TasksDashboard actions={actions} /> : <HrDashboard actions={actions} />}
      {canSubmit && (
        <div className="mt-6">
          <YourDay />
        </div>
      )}
    </>
  );
}

/** Until Stage 18E: the greeting, your daily update and your work. */
function EmployeeHome() {
  const { hasPermission } = useAuth();
  const canSubmit = hasPermission('daily_reports.submit_own');
  const canTasks = hasPermission('tasks.view');
  const canReport = hasPermission('reports.view');
  return (
    <>
      <Greeting />
      <div className="flex flex-col gap-6">
        {canSubmit && <YourDay />}
        {(canTasks || canReport) && (
          <Board title="Work" description="Your tasks and projects">
            {canTasks && <MyWorkCard />}
            {canReport && <ProjectsCard />}
          </Board>
        )}
        {canReport && (
          <Board title="Trends" description="Your last 8 weeks">
            <PulseCard />
          </Board>
        )}
      </div>
    </>
  );
}

/** Your daily update for today and your recent days. */
function YourDay() {
  const days = useHomeData('days');
  return (
    <Panel title="Your day" icon={NotebookPen} bodyClassName="grid grid-cols-1 divide-line lg:grid-cols-2 lg:divide-x">
      <TodayUpdate days={days} />
      <Rhythm days={days} />
    </Panel>
  );
}
