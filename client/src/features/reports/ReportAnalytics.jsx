import { useMemo, useState } from 'react';
import { Panel } from '../../components/ui/Panel.jsx';
import { Segmented } from '../../components/ui/Segmented.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { useAuth } from '../auth/authContext.js';
import { localIso } from '../home/overview/overviewData.js';
import { overtimeTop, periodMonths, punctualityOf, rateBars } from './reportCentreData.js';

/*
 * Stage 21E — the analytics at the top of the report centre (mockup "Reports"): Month / Quarter / Year, the
 * attendance rate per day or month with its average, punctuality and approved overtime per person. Real data:
 * /hrms/dashboard/month per month (rate, byDate, punctuality) and /hr-requests/overtime per month.
 */

const TABS = [
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: 'Quarter' },
  { value: 'year', label: 'Year' },
];
const pad = (n) => String(n).padStart(2, '0');
const time = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** 'y-m,y-m,…' for the months a tab covers (a plain string, so it is a stable memo dependency). */
const periodKey = (tab, today) =>
  periodMonths(tab, today)
    .map((m) => `${m.year}-${m.month}`)
    .join(',');

/** Loads /hrms/dashboard/month for each 'year-month' in `key` (comma separated). */
const monthsLoader = (entityId, key) => (signal) =>
  Promise.all(
    key.split(',').map((ym) => {
      const [y, m] = ym.split('-');
      return apiRequest(`/hrms/dashboard/month?entityId=${entityId}&year=${y}&month=${m}`, { signal });
    }),
  ).then((answers) => ({ data: { months: answers.map((a) => a.data), at: new Date() } }));

/** Loads /hr-requests/overtime for each month in `key` (nothing without permission). */
const overtimeLoader = (entityId, key, allowed) => (signal) =>
  allowed
    ? Promise.all(
        key.split(',').map((ym) => {
          const [y, m] = ym.split('-');
          return apiRequest(`/hr-requests/overtime?entityId=${entityId}&month=${y}-${pad(m)}`, { signal });
        }),
      ).then((answers) => ({ data: answers.map((a) => a.data) }))
    : Promise.resolve({ data: null });

export function ReportAnalytics({ entityId }) {
  const { hasPermission } = useAuth();
  const canOvertime = hasPermission('hr_requests.view_all');
  const [tab, setTab] = useState('month');
  const today = localIso(new Date());
  const key = useMemo(() => periodKey(tab, today), [tab, today]);

  const loadMonths = useMemo(() => monthsLoader(entityId, key), [entityId, key]);
  const overview = useApiData(loadMonths);
  const loadOvertime = useMemo(() => overtimeLoader(entityId, key, canOvertime), [entityId, key, canOvertime]);
  const overtime = useApiData(loadOvertime);

  const answers = overview.data?.months ?? [];
  const rate = rateBars(tab, answers, today);
  const punctuality = punctualityOf(answers);
  const people = answers[answers.length - 1]?.headcount?.people ?? null;
  const entityName = answers[0]?.entity?.name;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Period" value={tab} onChange={setTab} options={TABS} />
        {overview.data && (
          <p className="font-mono text-[11.5px] text-ink-faint">
            Refreshed {time.format(overview.data.at)}
            {entityName ? ` · ${entityName}` : ''}
            {people !== null ? ` · ${people === 1 ? '1 person' : `${people} people`}` : ''}
          </p>
        )}
      </div>
      {overview.error && <p className="text-small text-danger-text">{overview.error.message}</p>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RateChart tab={tab} rate={rate} loading={overview.loading && !overview.data} />
        <PunctualityDonut data={punctuality} loading={overview.loading && !overview.data} />
      </div>
      {canOvertime && (
        <OvertimeCard rows={overtime.data ? overtimeTop(overtime.data) : null} loading={overtime.loading} />
      )}
    </div>
  );
}

function RateChart({ tab, rate, loading }) {
  const last = rate.bars.length - 1;
  return (
    <Panel
      className="op-up"
      title="Attendance rate"
      description={`${tab === 'month' ? 'Each working day this month' : tab === 'quarter' ? 'The last 3 months' : 'The last 12 months'} · dashed line = average`}
      actions={
        <span className="font-heading text-[32px] leading-none font-bold tracking-[-0.04em] tabular-nums">
          {rate.headline === null ? '—' : `${rate.headline}%`}
        </span>
      }
    >
      {loading ? (
        <Skeleton className="h-[220px] w-full rounded-xl" />
      ) : rate.bars.length === 0 ? (
        <p className="flex h-[220px] items-center justify-center text-small text-ink-muted">
          No attendance has been calculated in this period yet.
        </p>
      ) : (
        <div className="pt-5">
          {/* Bars and the average line share one box, so the line sits exactly at the average. */}
          <div className="relative h-[170px]">
            <ol className="flex h-full items-end gap-1.5" aria-label="Attendance rate per period">
              {rate.bars.map((b, i) => (
                <li key={b.key} className="relative flex h-full min-w-0 flex-1 items-end justify-center">
                  <span
                    className={`op-grow-y w-full max-w-[38px] rounded-[6px] ${i === last ? 'bg-fill' : 'bg-[color-mix(in_srgb,var(--color-fill)_35%,var(--color-surface-alt))]'}`}
                    style={{ height: `${b.value ?? 0}%`, animationDelay: `${i * 40}ms` }}
                  />
                  {b.value !== null && (
                    <span
                      aria-hidden="true"
                      className="absolute font-mono text-[10px] text-ink-faint tabular-nums"
                      style={{ bottom: `calc(${b.value}% + 3px)` }}
                    >
                      {b.value}
                    </span>
                  )}
                  <span className="sr-only">{`${b.label}: ${b.value === null ? 'no data' : `${b.value}%`}`}</span>
                </li>
              ))}
            </ol>
            {rate.average !== null && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ink-faint"
                style={{ bottom: `${rate.average}%` }}
              >
                <span className="absolute -top-4 right-0 bg-surface pl-1 font-mono text-[10px] text-ink-faint">
                  avg {rate.average}%
                </span>
              </div>
            )}
          </div>
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {rate.bars.map((b, i) => (
              <span key={b.key} className="min-w-0 flex-1 text-center font-mono text-[10px] text-ink-faint">
                {tab !== 'month' || i % 2 === 0 ? b.label : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

const R = 46;
const C = 2 * Math.PI * R;
const COLORS = ['var(--color-fill)', 'var(--color-warning)', 'var(--color-danger)'];

function PunctualityDonut({ data, loading }) {
  const onTime = data.parts[0].pct;
  // Each segment's length and where it starts, worked out before rendering.
  const segments = data.parts.map((p, i) => {
    const len = data.total ? (p.value / data.total) * C : 0;
    const start = data.parts.slice(0, i).reduce((sum, q) => sum + (data.total ? (q.value / data.total) * C : 0), 0);
    return { ...p, len, start, color: COLORS[i] };
  });
  return (
    <Panel
      className="op-up"
      style={{ animationDelay: '70ms' }}
      title="Punctuality"
      description="All check-ins this period"
    >
      {loading ? (
        <Skeleton className="h-[220px] w-full rounded-xl" />
      ) : data.total === 0 ? (
        <p className="flex h-[200px] items-center justify-center text-small text-ink-muted">No check-ins yet.</p>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <div className="relative size-[150px]">
            <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
              <circle cx="60" cy="60" r={R} fill="none" stroke="var(--color-surface-alt)" strokeWidth="14" />
              {segments
                .filter((p) => p.value > 0)
                .map((p, i) => (
                  <circle
                    key={p.key}
                    cx="60"
                    cy="60"
                    r={R}
                    fill="none"
                    stroke={p.color}
                    strokeWidth="14"
                    strokeDasharray={`${Math.max(0, p.len - 1.5)} ${C}`}
                    strokeDashoffset={-p.start}
                    className="op-fade-in"
                    style={{ animationDelay: `${200 + i * 120}ms` }}
                  />
                ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-heading text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums">
                {onTime}%
              </span>
              <span className="mt-1 font-mono text-[9.5px] tracking-[0.1em] text-ink-faint">ON TIME</span>
            </div>
          </div>
          <ul className="flex w-full flex-col gap-2" aria-label={`Punctuality of ${data.total} check-ins`}>
            {data.parts.map((p, i) => (
              <li key={p.key} className="flex items-center gap-2 text-[12.5px]">
                <span aria-hidden="true" className="size-2.5 rounded-[3px]" style={{ background: COLORS[i] }} />
                <span className="flex-1 text-ink">{p.label}</span>
                <span className="font-mono text-ink-muted tabular-nums">
                  {p.pct}% · {p.value}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function OvertimeCard({ rows, loading }) {
  return (
    <Panel className="op-up" title="Overtime by person" description="Approved overtime this period, top 5">
      {loading && !rows ? (
        <Skeleton className="h-[140px] w-full rounded-xl" />
      ) : !rows || rows.length === 0 ? (
        <p className="py-6 text-center text-small text-ink-muted">No approved overtime in this period.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((p, i) => (
            <li key={p.id} className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-[12.5px]">
              <span className="truncate text-ink">{p.name}</span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
                <span
                  className={`op-grow-x block h-full rounded-full ${i === 0 ? 'bg-fill' : 'bg-[color-mix(in_srgb,var(--color-fill)_45%,var(--color-surface-alt))]'}`}
                  style={{ width: `${p.width * 100}%`, animationDelay: `${200 + i * 60}ms` }}
                />
              </span>
              <span className="font-mono text-ink-muted tabular-nums">{p.hours} h</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
