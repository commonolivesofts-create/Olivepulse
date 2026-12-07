import { Link } from 'react-router';
import { CalendarHeart, CircleCheck, Inbox, Wallet } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EvidenceLine } from '../../components/ui/EvidenceLine.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { formatDate, formatMoney } from '../../utils/format.js';

/**
 * Home for people who look after attendance (Grove, Stage 16D). Real data only (D-11), from requests the app
 * already makes elsewhere: the entity HRMS dashboard (/hrms/dashboard), open operational alerts (/alerts) and the
 * approvals waiting for this person (/my-approvals). Nothing is predicted and nothing is changed from here.
 */

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * One sentence about today, put together from the numbers by a fixed template (no AI), with its sources.
 * Parts that are zero are left out, so the sentence only names what needs a look.
 */
export function Briefing({ hr }) {
  const d = hr.dashboard.data;
  if (!d) return null;
  const waiting = d.waiting.requests + d.waiting.leave;
  const mine = hr.approvals.data?.length ?? 0;
  const openAlerts = (hr.alerts.data ?? []).filter((a) => a.status === 'OPEN').length;

  const facts = [
    d.today.late > 0 && `${plural(d.today.late, 'person', 'people')} came in late`,
    d.today.absent > 0 && `${d.today.absent} absent`,
    d.today.missingPunch > 0 && plural(d.today.missingPunch, 'missing punch', 'missing punches'),
  ].filter(Boolean);
  const queue = [
    hr.canApprove && mine > 0 && `${plural(mine, 'request')} ${mine === 1 ? 'waits' : 'wait'} for your decision`,
    waiting > 0 && `${plural(waiting, 'request')} open in total`,
    openAlerts > 0 && plural(openAlerts, 'open alert'),
  ].filter(Boolean);

  const opening =
    d.people.active === 0
      ? 'Nobody you look after is assigned to this entity yet'
      : `${d.today.present} of ${d.people.active} active people are present today`;
  const sentence =
    opening +
    (facts.length ? `; ${joinWords(facts)}.` : '.') +
    (queue.length ? ` ${capitalise(joinWords(queue))}.` : ' Nothing is waiting for a decision.');

  return (
    <section aria-label="Today in brief" className="rounded-xl border border-line bg-primary-soft/50 px-5 py-4">
      <p className="mb-1 text-overline font-bold tracking-wider text-primary uppercase">Today in brief</p>
      <p className="max-w-[75ch] font-heading text-[17px] leading-snug font-bold text-ink">{sentence}</p>
      <div className="mt-2">
        <EvidenceLine>
          {[
            'attendance today',
            'request queues',
            hr.canAlerts && 'operational alerts',
            hr.canApprove && 'your approvals',
          ]
            .filter(Boolean)
            .join(' · ')}{' '}
          · {formatDate(d.date)}
        </EvidenceLine>
      </div>
    </section>
  );
}

/** Today's attendance counts; each opens the attendance register. */
export function TodayCounts({ hr }) {
  const { data: d, error, loading } = hr.dashboard;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (loading && !d) return <Skeleton className="h-24" />;
  if (!d) return null;
  return (
    <StatGrid
      columns={4}
      items={[
        { label: 'Present', value: d.today.present, to: '/hrms/attendance' },
        { label: 'Late', value: d.today.late, tone: 'warning', to: '/hrms/attendance' },
        { label: 'Absent', value: d.today.absent, tone: 'danger', to: '/hrms/attendance' },
        { label: 'On leave', value: d.today.onLeave, to: '/hrms/leave/calendar' },
        { label: 'Half day', value: d.today.halfDay, to: '/hrms/attendance' },
        { label: 'Missing punch', value: d.today.missingPunch, tone: 'warning', to: '/hrms/attendance' },
        { label: 'Waiting for review', value: d.today.pendingReview, tone: 'warning', to: '/hrms/attendance' },
        { label: 'Not calculated yet', value: Math.max(0, d.people.active - d.today.recorded) },
      ]}
    />
  );
}

const ALERT_TONE = { CRITICAL: 'danger', WARNING: 'warning' };
// Full class names, so Tailwind finds them.
const STRIPE = { danger: 'bg-danger', warning: 'bg-warning', info: 'bg-info' };

/** What needs someone today, most urgent first: critical alerts, your approvals, other alerts, attendance gaps. */
export function NeedsAttention({ hr }) {
  const d = hr.dashboard.data;
  const open = (hr.alerts.data ?? []).filter((a) => a.status === 'OPEN');
  const mine = hr.approvals.data?.length ?? 0;
  const items = [
    ...open.filter((a) => a.severity === 'CRITICAL').map((a) => alertItem(a)),
    hr.canApprove &&
      mine > 0 && {
        key: 'approvals',
        tone: 'warning',
        tag: 'Approval',
        title: `${plural(mine, 'request')} ${mine === 1 ? 'waits' : 'wait'} for your decision`,
        to: '/hrms/approvals',
      },
    ...open.filter((a) => a.severity !== 'CRITICAL').map((a) => alertItem(a)),
    d?.today.missingPunch > 0 && {
      key: 'missing',
      tone: 'warning',
      tag: 'Attendance',
      title: `${plural(d.today.missingPunch, 'missing punch', 'missing punches')} today`,
      meta: 'Fix them before the month is approved',
      to: '/hrms/attendance',
    },
    d?.today.pendingReview > 0 && {
      key: 'review',
      tone: 'info',
      tag: 'Attendance',
      title: `${plural(d.today.pendingReview, 'day')} waiting for review`,
      to: '/hrms/attendance',
    },
  ].filter(Boolean);
  const shown = items.slice(0, 6);
  const loading = hr.dashboard.loading || hr.alerts.loading || hr.approvals.loading;

  return (
    <Panel
      title="Needs attention"
      icon={Inbox}
      bodyClassName=""
      actions={
        items.length > shown.length && <span className="text-caption text-ink-muted">{items.length} in all</span>
      }
    >
      {loading && items.length === 0 && <Skeleton className="m-4 h-16" />}
      {!loading && items.length === 0 && (
        <p className="flex items-center gap-2 px-4 py-4 text-small text-ink-muted">
          <CircleCheck aria-hidden="true" className="text-success" />
          Nothing needs you right now.
        </p>
      )}
      {shown.length > 0 && (
        <ul className="divide-y divide-line">
          {shown.map((item) => (
            <li key={item.key}>
              <Link
                to={item.to}
                className="flex items-start gap-3 px-4 py-2.5 transition-colors hover:bg-surface-alt focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
              >
                <span aria-hidden="true" className={`mt-1 w-[3px] self-stretch rounded-full ${STRIPE[item.tone]}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-small font-semibold text-ink">{item.title}</span>
                  {item.meta && <span className="block text-caption text-ink-muted">{item.meta}</span>}
                </span>
                <Badge tone={item.tone}>{item.tag}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function alertItem(a) {
  return {
    key: `alert-${a.id}`,
    tone: ALERT_TONE[a.severity] ?? 'info',
    tag: a.severity === 'CRITICAL' ? 'Critical' : 'Alert',
    title: a.title,
    meta: [a.entity?.name, `since ${formatDate(a.firstSeenAt)}`].filter(Boolean).join(' · '),
    to: '/hrms/alerts',
  };
}

/** Holidays in the next 30 days and the latest payroll, from the same dashboard answer. */
export function ComingUp({ hr }) {
  const d = hr.dashboard.data;
  if (!d) return null;
  return (
    <Panel title="Coming up" icon={CalendarHeart} bodyClassName="">
      <ul className="divide-y divide-line">
        {d.holidays.length === 0 && (
          <li className="px-4 py-3 text-small text-ink-muted">No holidays in the next 30 days.</li>
        )}
        {d.holidays.map((h) => (
          <li key={h.date} className="flex items-center justify-between gap-3 px-4 py-2.5 text-small">
            <span className="flex items-center gap-2">
              <Badge tone="info">Holiday</Badge>
              <span className="text-ink">{h.name}</span>
            </span>
            <span className="font-mono text-ink-muted">{formatDate(h.date)}</span>
          </li>
        ))}
        {d.payroll && (
          <li className="flex items-center justify-between gap-3 px-4 py-2.5 text-small">
            <span className="flex items-center gap-2">
              <Wallet aria-hidden="true" className="text-primary" />
              <span className="text-ink">
                Payroll {d.payroll.periodMonth} · {plural(d.payroll.people, 'person', 'people')}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="font-mono text-ink-muted">{formatMoney(d.payroll.netPay)} net</span>
              <Badge>{d.payroll.status}</Badge>
            </span>
          </li>
        )}
      </ul>
    </Panel>
  );
}

/** ['a', 'b', 'c'] → "a, b and c" */
function joinWords(parts) {
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);
