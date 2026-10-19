import { UsersRound } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchTeamSummary } from '../dailyReports/dailyReportsApi.js';

const loadSummary = (signal) => fetchTeamSummary(signal);

/** Team daily updates for Managers and Admins (D-57). Every number opens the monitor with that filter. */
export function TeamDailyWidget() {
  const { data, error, loading } = useApiData(loadSummary);

  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">Could not load team daily updates.</Alert>;
  if (!data.setup) return null; // the "not set up" message is shown by Today's update

  const today = data.todaySummary;
  return (
    <Panel
      title="Team daily updates"
      description={`${today.people} ${today.people === 1 ? 'person' : 'people'} you oversee`}
      icon={UsersRound}
      actions={
        <LinkButton to="/daily-updates/team" icon={UsersRound}>
          Open the monitor
        </LinkButton>
      }
    >
      <StatGrid
        items={[
          { label: 'Submitted today', value: today.submitted, to: '/daily-updates/team?state=SUBMITTED' },
          { label: 'Still due today', value: today.due, to: '/daily-updates/team?state=DUE' },
          { label: 'Missing today', value: today.missing, to: '/daily-updates/team?state=MISSING', tone: 'danger' },
          {
            label: 'Missing, last 7 days',
            value: data.week.missing,
            to: `/daily-updates/team/period?from=${data.week.from}&to=${data.week.to}`,
            tone: 'danger',
          },
        ]}
      />
    </Panel>
  );
}
