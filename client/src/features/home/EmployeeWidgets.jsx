import { UserCheck, Users } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { PersonList } from '../../components/ui/PersonList.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { countLabel } from '../../utils/format.js';
import { fetchSummary } from '../employees/employeesApi.js';

const loadSummary = (signal) => fetchSummary(signal);

/**
 * Real employee numbers for the home page (decision D-11). Every number links to the matching list,
 * so it can be checked against the source records.
 */
export function EmployeeWidgets({ showCounts }) {
  const { data, error, loading } = useApiData(loadSummary);

  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">Could not load employee information.</Alert>;

  return (
    <>
      {showCounts && (
        <Panel title="Employees" description="Everyone in your scope" icon={Users}>
          <StatGrid
            items={[
              { label: 'Active', value: data.counts.active, to: '/employees' },
              { label: 'Awaiting activation', value: data.counts.awaitingActivation, to: '/employees?account=INVITED' },
              { label: 'Inactive', value: data.counts.inactive, to: '/employees?status=INACTIVE' },
              { label: 'Without a manager', value: data.counts.withoutManager, to: '/employees?noManager=true' },
            ]}
          />
        </Panel>
      )}
      <Panel
        title="Your direct reports"
        description={countLabel(data.directReports.length, 'person', 'people')}
        icon={UserCheck}
      >
        {data.directReports.length === 0 ? (
          <p className="text-ink-muted">Nobody reports to you directly.</p>
        ) : (
          <PersonList
            people={data.directReports.map((person) => ({
              id: person.id,
              name: person.displayName,
              to: `/employees/${person.id}`,
              detail: person.jobTitle || person.employeeCode,
            }))}
          />
        )}
      </Panel>
    </>
  );
}
