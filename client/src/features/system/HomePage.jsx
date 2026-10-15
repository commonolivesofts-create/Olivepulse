import { Activity, Database, Monitor, RefreshCw, Server } from 'lucide-react';
import { StatusRow } from '../../components/StatusRow.jsx';
import { useReadiness } from './useReadiness.js';

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function HomePage() {
  const { api, database, detail, checkedAt, recheck } = useReadiness();
  const isChecking = api === 'checking';
  const allUp = api === 'up' && database === 'up';

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2.5 px-4">
          <span className="flex size-8 items-center justify-center rounded-md bg-primary text-white">
            <Activity size={18} strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="text-[15px] font-semibold text-ink">OlivePulse</span>
          <span className="text-[13px] text-ink-muted">by OliveSoft</span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-xl font-semibold text-ink">System status</h1>
        <p className="mt-1 text-ink-muted">Checks that the web app, the API server and the database are connected.</p>

        <section aria-labelledby="status-heading" className="mt-6 rounded-lg border border-line bg-surface">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <h2 id="status-heading" className="font-semibold text-ink">
              Connections
            </h2>
            <button
              type="button"
              onClick={recheck}
              disabled={isChecking}
              className="inline-flex h-control items-center gap-2 rounded-md border border-line-strong bg-surface px-3 font-medium text-ink hover:bg-surface-alt disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                size={15}
                strokeWidth={2}
                aria-hidden="true"
                className={isChecking ? 'animate-spin' : undefined}
              />
              Check again
            </button>
          </div>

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
              <p className="font-medium text-danger">{detail.message}</p>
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
        </section>
      </main>
    </div>
  );
}
