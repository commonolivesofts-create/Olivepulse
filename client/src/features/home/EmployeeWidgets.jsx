import { Link } from 'react-router';
import { UserCheck, Users } from 'lucide-react';
import { Panel } from '../../components/ui/Panel.jsx';
import { PersonList } from '../../components/ui/PersonList.jsx';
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
  if (error) return <p className="text-danger-text">Could not load employee information.</p>;

  return (
    <>
      {showCounts && (
        <Panel title="Employees" description="Everyone in your scope" icon={Users}>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
            <Count label="Active" value={data.counts.active} to="/employees" />
            <Count label="Awaiting activation" value={data.counts.awaitingActivation} to="/employees?account=INVITED" />
            <Count label="Inactive" value={data.counts.inactive} to="/employees?status=INACTIVE" />
            <Count label="Without a manager" value={data.counts.withoutManager} to="/employees?noManager=true" />
          </dl>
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

function Count({ label, value, to }) {
  return (
    <div className="bg-surface px-3 py-3">
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd>
        <Link
          to={to}
          className="font-heading text-[22px] leading-tight font-semibold text-ink tabular-nums hover:text-primary hover:underline"
        >
          {value}
        </Link>
      </dd>
    </div>
  );
}
