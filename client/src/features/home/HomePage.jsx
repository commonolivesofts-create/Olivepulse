import { NotebookPen } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useAuth } from '../auth/authContext.js';
import { EntitySwitcher } from '../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../hrms/useActiveEntity.js';
import { Board } from './Board.jsx';
import { HomeKpis } from './HomeKpis.jsx';
import {
  HealthCard,
  MyWorkCard,
  PeopleCards,
  ProjectsCard,
  PulseCard,
  TeamTasksCards,
  TeamTodayCard,
  TeamsCard,
  UrgentCard,
} from './HomeSections.jsx';
import { Briefing, ComingUp, NeedsAttention, TodayCounts } from './HrToday.jsx';
import { useHomeData } from './homeData.js';
import { useHrToday } from './useHrToday.js';
import { Rhythm, TodayUpdate } from './TodayParts.jsx';

const dateLabel = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function greeting(hour) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Role-based home page (spec 6.1, D-86), Grove (Stage 16D). Real data only (D-11); every number links to the list
 * or report it counts. Top to bottom, each part shown only to people who may see it:
 *   the greeting · for people who look after attendance: today in brief, today's counts, needs attention and
 *   coming up · your daily update and rhythm · the work boards (this week, trends, work, team, people and system).
 */
export function HomePage() {
  const { me, hasPermission } = useAuth();
  const { role } = me;
  const canHr = hasPermission('attendance.view_team');
  const canSubmit = hasPermission('daily_reports.submit_own');
  const canReport = hasPermission('reports.view');
  const canTeamDaily = hasPermission('daily_reports.view_compliance');
  const canTasks = hasPermission('tasks.view');
  const canHealth = hasPermission('system.view_status');
  // Admins and managers see real employee numbers; employees only see their own account (D-11).
  const showEmployees = hasPermission('employees.view') && role.dataScope !== 'SELF';

  return (
    <>
      {canHr ? <HrSection /> : <Greeting />}

      <div className="mt-4 flex flex-col gap-4">
        {canSubmit && <YourDay />}

        {canReport && (
          <Board title="This week" description="Click any title to open the report behind the number" minPane={230}>
            <HomeKpis />
          </Board>
        )}

        {(canReport || canTeamDaily) && (
          <Board
            title="Trends"
            description="The last 8 weeks and today"
            gridClassName={canReport && canTeamDaily ? 'xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]!' : ''}
          >
            {canReport && <PulseCard />}
            {canTeamDaily && <TeamTodayCard />}
          </Board>
        )}

        {(canTasks || canReport) && (
          <Board title="Work" description="Your tasks, what is overdue and how projects are going">
            {canTasks && <MyWorkCard />}
            {canReport && <UrgentCard />}
            {canReport && <ProjectsCard />}
          </Board>
        )}

        {role.dataScope !== 'SELF' && (canTasks || canReport) && (
          <Board title="Team" description="Daily updates by team, approvals and team tasks">
            {canReport && <TeamsCard />}
            {canTasks && <TeamTasksCards />}
          </Board>
        )}

        {(showEmployees || canHealth) && (
          <Board title="People and system">
            {showEmployees && <PeopleCards showCounts={role.dataScope === 'ALL'} />}
            {canHealth && <HealthCard />}
          </Board>
        )}
      </div>
    </>
  );
}

/** The page title: the greeting, your role and code. `actions` sit on the right (the entity switcher). */
function Greeting({ actions }) {
  const { role, employee } = useAuth().me;
  const now = new Date();
  return (
    <PageHeader
      eyebrow={dateLabel.format(now)}
      title={`${greeting(now.getHours())}, ${employee.displayName.split(' ')[0]}`}
      description={[role.name, employee.jobTitle, employee.employeeCode].filter(Boolean).join(' · ')}
      actions={actions}
    />
  );
}

/**
 * The greeting with the entity switcher, then today in brief, today's counts, needs attention and coming up for
 * the chosen entity. One useActiveEntity, so the switcher and the numbers always agree.
 */
function HrSection() {
  const { context, entityId, setEntityId } = useActiveEntity();
  const hr = useHrToday(entityId);
  return (
    <>
      <Greeting actions={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />} />
      <div className="flex flex-col gap-4">
        <Briefing hr={hr} />
        <TodayCounts hr={hr} />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <NeedsAttention hr={hr} />
          <ComingUp hr={hr} />
        </div>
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
