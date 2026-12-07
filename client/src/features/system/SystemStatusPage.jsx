import { Activity, Cog, Database, Mail, Monitor, RefreshCw, Server } from '../../components/ui/symbols.jsx';
import { StatusRow } from '../../components/StatusRow.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useReadiness } from './useReadiness.js';
import { useApiData } from '../../hooks/useApiData.js';
import { fetchEmailStatus, fetchWorkerStatus } from '../notifications/notificationsApi.js';
import { SKIP_REASONS } from '../notifications/notificationLabels.js';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { formatDateTime } from '../../utils/format.js';

const loadWorker = (signal) => fetchWorkerStatus(signal);
const loadEmail = (signal) => fetchEmailStatus(signal);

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
          <div role="alert" className="border-t border-line bg-danger-soft/50 px-4 py-3 text-small">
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
          <p className="border-t border-line px-4 py-2 text-small text-ink-muted">
            Last checked at {timeFormat.format(checkedAt)}
          </p>
        )}
      </Panel>

      <WorkerStatus />
      <EmailStatus />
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
        <p className="border-t border-line px-4 py-2 text-small text-ink-muted">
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

/** Email health (NOT-003): where emails go, and whether the last ones were sent. */
function EmailStatus() {
  const { data, error, reload } = useApiData(loadEmail);
  const status = error ? 'unknown' : !data ? 'checking' : data.status;
  const labels = { up: 'Sending', down: 'Failing', unknown: 'No emails yet' };
  return (
    <Panel
      title="Email"
      icon={Mail}
      bodyClassName=""
      className="mt-4"
      actions={
        <>
          <LinkButton to="/admin/email" icon={Mail}>
            Email settings
          </LinkButton>
          <Button variant="secondary" icon={RefreshCw} onClick={reload}>
            Check again
          </Button>
        </>
      }
    >
      <ul className="divide-y divide-line" aria-live="polite">
        <StatusRow
          icon={Mail}
          name="Email delivery"
          description={data?.transport.label ?? 'Checking…'}
          status={status === 'unknown' && data ? 'unknown' : status}
          label={data ? labels[data.status] : undefined}
          extra={data?.lastSentAt ? `Last sent ${formatDateTime(data.lastSentAt)}` : undefined}
        />
      </ul>
      {data && (
        <p className="border-t border-line px-4 py-2 text-small text-ink-muted">
          Last 24 hours: {data.sent24h} sent, {data.failed24h} failed (will retry), {data.gaveUp24h} given up.
          {data.lastFailure &&
            ` Last failure ${formatDateTime(data.lastFailure.at)}: ${SKIP_REASONS[data.lastFailure.errorCode] ?? data.lastFailure.errorCode}.`}
        </p>
      )}
    </Panel>
  );
}
