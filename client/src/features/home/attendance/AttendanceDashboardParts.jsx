import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../../../components/ui/Avatar.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Dialog } from '../../../components/ui/Dialog.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Panel } from '../../../components/ui/Panel.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { TextAreaField } from '../../../components/ui/TextAreaField.jsx';
import { formatDate } from '../../../utils/format.js';
import { bulkDecideRequests } from '../../requests/requestsApi.js';
import { densityCells, densityStep, flowBars } from './attendanceDashboardData.js';

/*
 * Stage 21A — the widgets of the Attendance & HR dashboard, after the v2 mockup. Real data only; every animation
 * stops with reduced motion and "Pause animations".
 */

const stagger = (i, base = 0) => ({ animationDelay: `${base + i * 70}ms` });

/* ---------------- LIVE marquee ---------------- */

const KIND = {
  IN: { text: 'checked in', dot: 'bg-fill' },
  OUT: { text: 'checked out', dot: 'bg-info' },
  PUNCH: { text: 'punched', dot: 'bg-ink-faint' },
};

/** Today's latest check-ins scrolling sideways (pauses on hover). The first copy is the readable list. */
export function LiveTicker({ punches }) {
  const items = punches ?? [];
  const row = (hidden) => (
    <ul className="flex shrink-0 gap-9 pr-9" aria-hidden={hidden || undefined}>
      {items.map((p) => (
        <li key={p.id} className="flex items-center gap-2 text-[13px] whitespace-nowrap text-ink-muted">
          <span aria-hidden="true" className={`size-1.5 rounded-[2px] ${KIND[p.kind]?.dot ?? 'bg-ink-faint'}`} />
          <span className="font-semibold text-ink">{p.employee.displayName}</span>
          {KIND[p.kind]?.text ?? 'punched'}
          <time dateTime={p.at} className="font-mono text-[11.5px] text-ink-faint tabular-nums">
            {p.time}
          </time>
        </li>
      ))}
    </ul>
  );
  return (
    <section
      aria-label="Latest check-ins today"
      className="op-marquee-box op-fade-in flex items-center gap-3.5 overflow-hidden rounded-[14px] border border-line bg-surface px-3.5 py-2.5"
    >
      <p className="flex shrink-0 items-center gap-2 font-mono text-[11px] font-medium tracking-[0.1em] text-primary">
        <span aria-hidden="true" className="op-live-dot size-2 rounded-full bg-fill" />
        LIVE
      </p>
      {items.length === 0 ? (
        <p className="text-[13px] text-ink-muted">No check-ins yet today.</p>
      ) : (
        <div className="op-marquee-mask min-w-0 flex-1 overflow-hidden" tabIndex={0}>
          <div className="op-marquee flex w-max">
            {row(false)}
            {row(true)}
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- Check-in flow ---------------- */

/** Arrivals per 15 minutes today, on time and late stacked, with the grace cutoff as a dashed line. */
export function CheckInFlow({ today, loading }) {
  const { bars, cutoffAt } = flowBars(today?.arrivals ?? [], today?.graceCutoff ?? null);
  const total = bars.reduce((s, b) => s + b.total, 0);
  return (
    <Panel
      title="Check-in flow"
      description={`Arrivals per 15 minutes${today?.graceCutoff ? ` · grace period ends ${today.graceCutoff}` : ''}`}
      actions={
        <div className="flex gap-3.5 text-[12px] font-medium text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[3px] bg-fill" />
            On time
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="size-2 rounded-[3px] bg-warning" />
            Late
          </span>
        </div>
      }
      className="op-up"
    >
      {loading && !today ? (
        <Skeleton className="h-[200px] w-full rounded-xl" />
      ) : total === 0 ? (
        <p className="flex h-[200px] items-center justify-center text-small text-ink-muted">
          Nobody has checked in yet today.
        </p>
      ) : (
        <div className="relative pt-6">
          <ol
            className="flex h-[180px] items-end gap-1.5"
            aria-label={`${total} people checked in today, by 15-minute period`}
          >
            {bars.map((b, i) => (
              <li key={b.from} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                {b.total > 0 && (
                  <span className="font-mono text-[10.5px] text-ink-faint tabular-nums" aria-hidden="true">
                    {b.total}
                  </span>
                )}
                <div
                  className="op-grow-y flex w-full max-w-[34px] flex-col justify-end overflow-hidden rounded-[5px]"
                  style={{ height: `${(b.onTimeHeight + b.lateHeight) * 100}%`, ...stagger(i, 100) }}
                >
                  {b.late > 0 && <span className="w-full bg-warning" style={{ flex: b.late }} />}
                  {b.onTime > 0 && <span className="w-full bg-fill" style={{ flex: b.onTime }} />}
                </div>
                <span className="sr-only">{`${b.from}: ${b.onTime} on time, ${b.late} late`}</span>
              </li>
            ))}
          </ol>
          {cutoffAt !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-6 border-l border-dashed border-ink-faint"
              style={{ left: `${(cutoffAt / bars.length) * 100}%` }}
            >
              <span className="absolute -top-0.5 left-1.5 font-mono text-[10.5px] whitespace-nowrap text-ink-faint">
                {today.graceCutoff} cutoff
              </span>
            </div>
          )}
          <div className="mt-2 flex gap-1.5" aria-hidden="true">
            {bars.map((b, i) => (
              <span key={b.from} className="min-w-0 flex-1 text-center font-mono text-[10.5px] text-ink-faint">
                {i % 2 === 0 ? b.from : ''}
              </span>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ---------------- Attendance rate ---------------- */

const R = 50;
const CIRC = 2 * Math.PI * R;

/** This month's attendance rate as a filling ring, the change from last month, and the rate per department. */
export function RateCard({ overview, loading, monthName }) {
  const rate = overview?.attendanceRate ?? null;
  const prev = overview?.previous?.attendanceRate ?? null;
  const diff = rate !== null && prev !== null ? Math.round((rate - prev) * 10) / 10 : null;
  const departments = (overview?.departments ?? []).filter((d) => d.working > 0).slice(0, 5);
  return (
    <Panel className="op-up" style={stagger(1)}>
      {loading && !overview ? (
        <Skeleton className="h-[260px] w-full rounded-xl" />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <div className="relative size-[118px] shrink-0">
              <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
                <circle cx="60" cy="60" r={R} fill="none" stroke="var(--color-surface-alt)" strokeWidth="12" />
                {rate !== null && (
                  <circle
                    cx="60"
                    cy="60"
                    r={R}
                    fill="none"
                    stroke="var(--color-fill)"
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={CIRC}
                    strokeDashoffset={CIRC * (1 - rate / 100)}
                    className="op-ring-fill"
                    style={{ '--op-ring-from': CIRC }}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-heading text-[26px] leading-none font-bold tracking-[-0.03em] tabular-nums">
                  {rate === null ? '—' : `${Math.round(rate)}%`}
                </span>
                <span className="mt-1 font-mono text-[9.5px] tracking-[0.1em] text-ink-faint uppercase">
                  This month
                </span>
              </div>
            </div>
            <div className="min-w-0">
              <h2 className="font-sans text-[15px] font-semibold tracking-normal text-ink">Attendance rate</h2>
              <p className="mt-1 text-[12.5px] text-ink-muted">
                {monthName}
                {diff !== null && ` · ${diff >= 0 ? 'up' : 'down'} ${Math.abs(diff)} pts from last month`}
              </p>
            </div>
          </div>
          {departments.length > 0 && (
            <ul className="flex flex-col gap-3" aria-label="Attendance rate by department">
              {departments.map((d, i) => (
                <li key={d.name}>
                  <div className="mb-1.5 flex justify-between text-[12.5px]">
                    <span className="truncate text-ink">{d.name}</span>
                    <span className="font-mono text-ink-muted tabular-nums">
                      {d.rate === null ? '—' : `${Math.round(d.rate)}%`}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
                    <div
                      className="op-grow-x h-full rounded-full bg-fill"
                      style={{ width: `${d.rate ?? 0}%`, ...stagger(i, 200) }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}

/* ---------------- Needs your decision ---------------- */

/**
 * Requests waiting for this person (HR requests and leave), oldest first, approved or declined right here.
 * Declining asks for the reason (required by the server). "Approve all" decides every one shown.
 */
export function NeedsDecision({ items, loading, onDecided }) {
  const [done, setDone] = useState({}); // key → 'APPROVE' | 'REJECT'
  const [busy, setBusy] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [remark, setRemark] = useState('');
  const [error, setError] = useState(null);
  const keyOf = (r) => `${r.source}:${r.id}`;
  const shown = (items ?? []).slice(0, 5);
  const pending = shown.filter((r) => !done[keyOf(r)]);

  const decide = async (rows, decision, why) => {
    setBusy(rows.length > 1 ? 'all' : keyOf(rows[0]));
    setError(null);
    try {
      await bulkDecideRequests({
        items: rows.map((r) => ({ source: r.source, id: r.id })),
        decision,
        ...(why ? { remark: why } : {}),
      });
      setDone((prev) => ({ ...prev, ...Object.fromEntries(rows.map((r) => [keyOf(r), decision])) }));
      onDecided?.();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  return (
    <Panel
      className="op-up"
      title="Needs your decision"
      actions={
        pending.length > 1 && (
          <Button variant="ghost" loading={busy === 'all'} onClick={() => decide(pending, 'APPROVE')}>
            Approve all
          </Button>
        )
      }
    >
      {loading && !items ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-11 w-full rounded-xl" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <p className="py-6 text-center text-small text-ink-muted">Nothing waits for you. </p>
      ) : (
        <>
          {error && (
            <p role="alert" className="mb-2 text-small text-danger-text">
              {error}
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {shown.map((r, i) => {
              const state = done[keyOf(r)];
              const range =
                r.fromDate && r.toDate
                  ? r.fromDate === r.toDate
                    ? formatDate(r.fromDate)
                    : `${formatDate(r.fromDate)} – ${formatDate(r.toDate)}`
                  : formatDate(r.createdAt.slice(0, 10));
              return (
                <li
                  key={keyOf(r)}
                  className="op-up flex items-center gap-3 rounded-[12px] px-2 py-2 hover:bg-surface-alt"
                  style={stagger(i, 300)}
                >
                  <Avatar name={r.employee?.displayName ?? '?'} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-[13.5px] font-semibold text-ink">
                      {r.employee?.displayName}
                      <span className="shrink-0 rounded-[6px] bg-surface-alt px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-ink-muted">
                        {r.type?.name ?? (r.source === 'LEAVE' ? 'Leave' : 'Request')}
                      </span>
                    </p>
                    <p className="truncate text-[12px] text-ink-muted">
                      <span className="font-mono tabular-nums">{range}</span>
                      {r.details?.units ? ` · ${r.details.units} day${Number(r.details.units) === 1 ? '' : 's'}` : ''}
                    </p>
                  </div>
                  {state ? (
                    <span
                      className={`flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-semibold ${
                        state === 'APPROVE' ? 'bg-success-soft text-success-text' : 'bg-danger-soft text-danger-text'
                      }`}
                    >
                      <Icon name={state === 'APPROVE' ? 'check' : 'close'} size={14} />
                      {state === 'APPROVE' ? 'Approved' : 'Declined'}
                    </span>
                  ) : (
                    <div className="flex shrink-0 gap-1.5">
                      <Button
                        variant="secondary"
                        icon="close"
                        iconOnly
                        label={`Decline ${r.employee?.displayName}'s request`}
                        disabled={busy !== null}
                        onClick={() => {
                          setRemark('');
                          setDeclining(r);
                        }}
                      />
                      <Button
                        icon="check"
                        iconOnly
                        label={`Approve ${r.employee?.displayName}'s request`}
                        loading={busy === keyOf(r)}
                        disabled={busy !== null && busy !== keyOf(r)}
                        onClick={() => decide([r], 'APPROVE')}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {(items?.length ?? 0) > shown.length && (
            <Link
              to="/hrms/approvals"
              className="mt-3 inline-block text-small font-medium text-primary hover:underline"
            >
              See all {items.length} waiting
            </Link>
          )}
        </>
      )}
      <Dialog
        open={declining !== null}
        onClose={() => setDeclining(null)}
        title="Decline request"
        description={declining ? `${declining.employee?.displayName} · ${declining.type?.name ?? 'Request'}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeclining(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy !== null}
              disabled={remark.trim().length < 3}
              onClick={async () => {
                if (await decide([declining], 'REJECT', remark.trim())) setDeclining(null);
              }}
            >
              Decline
            </Button>
          </>
        }
      >
        <TextAreaField
          label="Reason"
          hint="At least 3 characters; the employee sees it."
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          rows={3}
          data-autofocus
        />
      </Dialog>
    </Panel>
  );
}

/* ---------------- Out today ---------------- */

/** People on approved leave today, with the leave type and the day they are back. */
export function OutToday({ rows, loading, today }) {
  const out = (rows ?? [])
    .filter((r) => r.status === 'APPROVED' && r.fromDate <= today && r.toDate >= today)
    .sort((a, b) => (a.toDate < b.toDate ? -1 : 1));
  return (
    <Panel className="op-up" style={stagger(1)} title="Out today">
      {loading && !rows ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full rounded-xl" />
          ))}
        </div>
      ) : out.length === 0 ? (
        <p className="py-6 text-center text-small text-ink-muted">Everyone is in today.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {out.slice(0, 6).map((r, i) => (
            <li key={r.id} className="op-up flex items-center gap-3" style={stagger(i, 300)}>
              <Avatar name={r.employee.displayName} size="md" muted />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-ink">{r.employee.displayName}</p>
                <p className="text-[12px] text-ink-muted">
                  {r.toDate === today ? 'Back tomorrow' : `Until ${formatDate(r.toDate)}`}
                </p>
              </div>
              <span className="shrink-0 rounded-full border border-line-strong px-2 py-0.5 text-[11.5px] text-ink-muted">
                {r.leaveType?.name ?? 'Leave'}
              </span>
            </li>
          ))}
        </ul>
      )}
      {out.length > 6 && (
        <Link
          to="/hrms/leave/calendar"
          className="mt-3 inline-block text-small font-medium text-primary hover:underline"
        >
          {out.length - 6} more
        </Link>
      )}
    </Panel>
  );
}

/* ---------------- Attendance density ---------------- */

const STEP_OPACITY = [1, 0.3, 0.55, 0.8, 1];
const ROW_LABELS = ['M', '', 'W', '', 'F', '', 'S'];
const cellTitle = (c) =>
  `${formatDate(c.date)}: ${c.future ? 'still to come' : c.rate === null ? 'no working day' : `${Math.round(c.rate * 100)}% checked in`}`;

/** The last 20 weeks as a heatmap: how many of the people with a working day checked in. */
export function DensityHeatmap({ byDate, loading, today }) {
  const columns = densityCells(byDate ?? [], today, 20);
  return (
    <Panel
      className="op-up"
      style={stagger(2)}
      title="Attendance density"
      description="Last 20 weeks · share of people checked in"
    >
      {loading && !byDate ? (
        <Skeleton className="h-[130px] w-full rounded-xl" />
      ) : (
        <>
          <div className="flex gap-2" role="img" aria-label="Attendance density for the last 20 weeks">
            <div className="grid shrink-0 grid-rows-7 gap-[3px]" aria-hidden="true">
              {ROW_LABELS.map((l, i) => (
                <span key={i} className="flex h-3.5 items-center font-mono text-[9.5px] leading-none text-ink-faint">
                  {l}
                </span>
              ))}
            </div>
            <div className="grid flex-1 grid-flow-col grid-rows-7 gap-[3px]">
              {columns.map((column, ci) =>
                column.map((c) => {
                  const step = densityStep(c.rate);
                  return (
                    <span
                      key={c.date}
                      title={cellTitle(c)}
                      className={`op-fade-in h-3.5 min-w-0 rounded-[3px] ${step === 0 ? 'bg-surface-alt' : 'bg-fill'}`}
                      style={{ opacity: step === 0 ? 1 : STEP_OPACITY[step], animationDelay: `${400 + ci * 22}ms` }}
                    />
                  );
                }),
              )}
            </div>
          </div>
          <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-ink-faint" aria-hidden="true">
            Less
            {[0, 1, 2, 3, 4].map((s) => (
              <span
                key={s}
                className={`size-2.5 rounded-[3px] ${s === 0 ? 'bg-surface-alt' : 'bg-fill'}`}
                style={{ opacity: s === 0 ? 1 : STEP_OPACITY[s] }}
              />
            ))}
            More
          </div>
        </>
      )}
    </Panel>
  );
}
