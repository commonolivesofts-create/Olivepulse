import { Activity, Cog, Database, Monitor, RefreshCw, Server } from 'lucide-react';
import { StatusRow } from '../../components/StatusRow.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useReadiness } from './useReadiness.js';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchWorkerStatus } from '../notifications/notificationsApi.js';
import { formatDateTime } from '../../utils/format.js';

const loadWorker = (signal) => fetchWorkerStatus(signal);

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Admin page showing whether the web app, API and database are connected (GET /api/v1/ready). */
export function SystemStatusPage() {
  const { api, database, detail, checkedAt, recheck } = useReadiness();
  const isChecking = api === 'checking';
  const allUp = api === 'up' && database === 'up';

  return (
    <>
      <PageHeader
        title="System status"
        description="Checks that the web app, the API server and the database are connected."
      />

      <Panel
        title="Connections"
        icon={Activity}
        bodyClassName=""
        actions={
          <Button variant="secondary" icon={RefreshCw} onClick={recheck} disabled={isChecking}>
            Check again
          </Button>
        }
      >
        <ul className="divide-y divide-line" aria-live="polite" aria-busy={isChecking}>
          <StatusRow icon={Monitor} name="Web app" description="React + Vite, running in your browser" status="up" />
          <StatusRow icon={Server} name="API server" description="Express — GET /api/v1/ready" status={api} />
          <StatusRow
            icon={Database}
            name="Database"
            description="MySQL-compatible database via Sequelize"
            status={database}
            extra={database === 'up' && detail?.database ? `${detail.database.latencyMs} ms` : undefined}
          />
        </ul>

        {!isChecking && !allUp && detail && (
          <div role="alert" className="border-t border-line bg-danger-soft/50 px-4 py-3 text-[13px]">
            <p className="font-medium text-danger-text">{detail.message}</p>
            <p className="mt-0.5 text-ink-muted">
              {api === 'down'
                ? 'Start the API in a terminal: cd server, then npm run dev.'
                : 'Make sure MySQL is running in the XAMPP Control Panel and server/.env has the right database settings.'}
              {detail.requestId && <span className="ml-1">Request ID: {detail.requestId}</span>}
            </p>
          </div>
        )}

        {checkedAt && (
          <p className="border-t border-line px-4 py-2 text-[13px] text-ink-muted">
            Last checked at {timeFormat.format(checkedAt)}
          </p>
        )}
      </Panel>

      <WorkerStatus />
    </>
  );
}

/** Is the background worker running? (it records a run every 5 minutes). */
function WorkerStatus() {
  const { data, error, reload } = useApiData(loadWorker);
  const status = error ? 'unknown' : !data ? 'checking' : data.healthy ? 'up' : 'down';
  return (
    <Panel
      title="Background worker"
      icon={Cog}
      bodyClassName=""
      className="mt-4"
      actions={
        <Button variant="secondary" icon={RefreshCw} onClick={reload}>
          Check again
        </Button>
      }
    >
      <ul className="divide-y divide-line" aria-live="polite">
        <StatusRow
          icon={Cog}
          name="Worker"
          description="Sends notifications and reminders — npm run worker"
          status={status}
          label={status === 'up' ? 'Running' : status === 'down' ? 'Not running' : undefined}
          extra={data?.lastRun ? `Last run ${formatDateTime(data.lastRun.at)}` : undefined}
        />
      </ul>
      {data && (
        <p className="border-t border-line px-4 py-2 text-[13px] text-ink-muted">
          {data.healthy
            ? `Running. ${data.pendingEvents} events waiting to be sent.`
            : 'Not running (no run in the last 15 minutes). Start it in a separate terminal: cd server, then npm run worker.'}
          {data.failedLast24h > 0 &&
            ` ${data.failedLast24h} failed runs in the last 24 hours — see the worker terminal.`}
        </p>
      )}
    </Panel>
  );
}
