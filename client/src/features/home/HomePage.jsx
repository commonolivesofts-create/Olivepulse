import { useAuth } from '../auth/authContext.js';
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
import { ProfileHero } from './ProfileHero.jsx';

/**
 * Role-based home page (spec 6.1, D-86). Real data only (D-11); every number links to the list or report it
 * counts. Redesign part 4: a big profile hero (you, your account, today's update and your rhythm), then a few
 * boards instead of many cards — This week, Trends, Work, Team, People and system. Inside a board the panes are
 * divided by hairlines; a pane someone may not see leaves the others more room.
 */
export function HomePage() {
  const { me, hasPermission } = useAuth();
  const { role } = me;
  const canReport = hasPermission('reports.view');
  const canTeamDaily = hasPermission('daily_reports.view_compliance');
  const canTasks = hasPermission('tasks.view');
  const canHealth = hasPermission('system.view_status');
  // Admins and managers see real employee numbers; employees only see their own account (D-11).
  const showEmployees = hasPermission('employees.view') && role.dataScope !== 'SELF';

  return (
    <>
      <ProfileHero />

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
    </>
  );
}
