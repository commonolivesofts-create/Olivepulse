import { NotebookPen } from '../../components/ui/symbols.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useAuth } from '../auth/authContext.js';
import { useHomeData } from './homeData.js';
import { AttendanceDashboard } from './attendance/AttendanceDashboard.jsx';
import { TaskDashboard } from './tasks/TaskDashboard.jsx';
import { useAppPanel } from '../../components/layout/useAppPanel.js';
import { UserDashboard } from './UserDashboard.jsx';
import { Rhythm, TodayUpdate } from './TodayParts.jsx';

/**
 * Role-based home page (spec 6.1, D-86). Stage 19:
 *  - People who oversee others' work (team task reports) get the Task Operations dashboard; people who oversee
 *    attendance (attendance.view_team) get the Attendance & HR dashboard. The two are separate (product owner,
 *    1 Dec 2026); someone with both follows the [ Task Operations | Attendance & HR ] switch in the header.
 *  - Everyone else gets the unified user panel (UserDashboard.jsx, Stage 18G): attendance and tasks together.
 * Real data only (D-11); every number links to the list or report it counts.
 */
export function HomePage() {
  const { me, hasPermission } = useAuth();
  const panel = useAppPanel();
  const canHr = hasPermission('attendance.view_team');
  const teamTasks = hasPermission('reports.view') && me.role.dataScope !== 'SELF';
  const canSubmit = hasPermission('daily_reports.submit_own');

  let mode = null;
  if (teamTasks && canHr) mode = panel === 'hrms' ? 'hrms' : 'tasks';
  else if (teamTasks) mode = 'tasks';
  else if (canHr) mode = 'hrms';
  if (!mode) return <EmployeeHome />;

  return (
    <>
      {mode === 'tasks' ? <TaskDashboard /> : <AttendanceDashboard />}
      {canSubmit && mode === 'tasks' && (
        <div className="mt-4">
          <YourDay />
        </div>
      )}
    </>
  );
}

/** The unified user panel (Stage 18G), then your daily update for today. */
function EmployeeHome() {
  const { hasPermission } = useAuth();
  return (
    <div className="flex flex-col gap-6">
      <UserDashboard />
      {hasPermission('daily_reports.submit_own') && <YourDay />}
    </div>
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
