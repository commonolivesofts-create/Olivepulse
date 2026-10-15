import { Link } from 'react-router';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchSummary } from '../employees/employeesApi.js';

const loadSummary = (signal) => fetchSummary(signal);

/**
 * Real employee numbers for the home page (decision D-11). Every number links to the matching list,
 * so it can be checked against the source records.
 */
export function EmployeeWidgets({ showCounts }) {
  const { data, error, loading } = useApiData(loadSummary);

  if (loading && !data) return <Spinner />;
  if (error) return <p className="text-danger">Could not load employee information.</p>;

  return (
    <>
      {showCounts && (
        <Panel title="Employees" description="Everyone in your scope">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line">
            <Count label="Active" value={data.counts.active} to="/employees" />
            <Count label="Awaiting activation" value={data.counts.awaitingActivation} to="/employees?account=INVITED" />
            <Count label="Inactive" value={data.counts.inactive} to="/employees?status=INACTIVE" />
            <Count label="Without a manager" value={data.counts.withoutManager} to="/employees?noManager=true" />
          </dl>
        </Panel>
      )}
      <Panel title="Your direct reports" description={`${data.directReports.length} people`}>
        {data.directReports.length === 0 ? (
          <p className="text-ink-muted">Nobody reports to you directly.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.directReports.map((person) => (
              <li key={person.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                <Link
                  to={`/employees/${person.id}`}
                  className="font-medium text-ink hover:text-primary hover:underline"
                >
                  {person.displayName}
                </Link>
                <span className="text-[13px] text-ink-muted">{person.jobTitle || person.employeeCode}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function Count({ label, value, to }) {
  return (
    <div className="bg-surface px-3 py-2.5">
      <dt className="text-[13px] text-ink-muted">{label}</dt>
      <dd>
        <Link to={to} className="text-lg font-semibold text-ink tabular-nums hover:text-primary hover:underline">
          {value}
        </Link>
      </dd>
    </div>
  );
}
