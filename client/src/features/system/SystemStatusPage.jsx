import { Activity, Database, Monitor, RefreshCw, Server } from 'lucide-react';
import { StatusRow } from '../../components/StatusRow.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { useReadiness } from './useReadiness.js';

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
    </>
  );
}
