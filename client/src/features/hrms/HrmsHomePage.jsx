import { useCallback } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarHeart,
  CalendarRange,
  Fingerprint,
  Globe2,
  Inbox,
  KeyRound,
  Plane,
  UserPlus,
  Users,
  Wallet,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { KpiCard, KpiGrid } from '../../components/ui/KpiCard.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { pct, useHrDashboard } from '../home/overview/overviewData.js';
import { EntityDashboard } from './EntityDashboard.jsx';
import { EntitySwitcher } from './EntitySwitcher.jsx';
import { fetchHrmsHome } from './hrmsApi.js';
import { entityTypeLabel } from './hrmsLabels.js';
import { useActiveEntity } from './useActiveEntity.js';

/**
 * Stage 20: the page title (HRMS · code · type · time zone · local date eyebrow, the entity name) and KPI cards
 * replace the pastel banner; the same numbers.
 * /hrms — the HRMS home for the active entity (spreadsheet rows 1, 4, 5; Stage 19 redesign). A pastel banner with the
 * entity (name, code, type, time zone, its local date) and four live numbers; then today's attendance and the
 * 14-day trend, what waits for approval, holidays and payroll (team attendance viewers); then quick links, how far
 * the entity's HRMS set-up has come and the viewer's own assignments. Real figures only.
 */
export function HrmsHomePage() {
  useDocumentTitle('HRMS');
  const { hasPermission } = useAuth();
  const { context, entityId, setEntityId, error, loading } = useActiveEntity();

  if (loading && !context) return <Skeleton className="h-[150px] w-full rounded-3xl" />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (context && context.entities.length === 0) {
    return (
      <Panel>
        <EmptyState
          icon={Building2}
          title="You are not assigned to an entity yet"
          action={
            hasPermission('entities.view') && (
              <LinkButton to="/hrms/entities" variant="primary">
                Open entities
              </LinkButton>
            )
          }
        >
          An HR administrator assigns each employee to Olive English School, Olivesoft Software or both. Ask them to add
          you, then come back here.
        </EmptyState>
      </Panel>
    );
  }
  return entityId ? (
    <EntityHome
      key={entityId}
      entityId={entityId}
      switcher={<EntitySwitcher context={context} entityId={entityId} onChange={setEntityId} />}
    />
  ) : null;
}

function EntityHome({ entityId, switcher }) {
  const { hasPermission } = useAuth();
  const canTeam = hasPermission('attendance.view_team');
  const load = useCallback((signal) => fetchHrmsHome(entityId, signal), [entityId]);
  const { data: home, error, loading } = useApiData(load);
  const dash = useHrDashboard(canTeam ? entityId : null);
  const d = dash.data;

  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (loading && !home) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-[150px] w-full rounded-3xl" />
        <div className="grid gap-4 xl:grid-cols-2">
          <Skeleton className="h-[220px] rounded-2xl" />
          <Skeleton className="h-[220px] rounded-2xl" />
        </div>
      </div>
    );
  }
  if (!home) return null;
  const { entity, summary, myAssignments } = home;

  const kpis = [];
  if (d) {
    const present = d.today.present + d.today.halfDay;
    const share = pct(present, d.people.active);
    kpis.push(
      { key: 'people', label: 'Active people', value: d.people.active, icon: Users, to: '/employees' },
      {
        key: 'present',
        label: 'Present today',
        value: present,
        icon: CalendarCheck,
        tone: 'success',
        chip: share === null ? undefined : `${share}%`,
        to: `/hrms/attendance/day?entityId=${entityId}&date=${d.date}`,
      },
      {
        key: 'waiting',
        label: 'Waiting for approval',
        value: d.waiting.requests + d.waiting.leave,
        icon: Inbox,
        tone: 'warning',
        to: '/hrms/approvals',
      },
      { key: 'holidays', label: 'Holidays in 30 days', value: d.holidays.length, icon: CalendarHeart, tone: 'info' },
    );
  } else if (summary) {
    kpis.push(
      { key: 'assigned', label: 'Assigned people', value: summary.assignedEmployees, icon: Users },
      { key: 'access', label: 'With HRMS access', value: summary.withHrmsAccess, icon: KeyRound, tone: 'success' },
      {
        key: 'unassigned',
        label: 'Not in any entity',
        value: summary.unassignedEmployees,
        icon: UserPlus,
        tone: 'warning',
      },
    );
  }

  const facts = [
    { icon: Building2, text: entityTypeLabel(entity.entityType) },
    { icon: Globe2, text: entity.timezone.replaceAll('_', ' ') },
    { icon: CalendarClock, text: `Today there: ${formatDate(home.date)}` },
  ];

  const links = [
    { to: '/hrms/attendance', label: 'Attendance register', icon: Fingerprint, show: canTeam },
    { to: '/hrms/my-attendance', label: 'My attendance', icon: CalendarCheck, show: !canTeam },
    {
      to: '/hrms/leave/approvals',
      label: 'Leave approvals',
      icon: Plane,
      show: hasPermission('leave_requests.approve') || hasPermission('leave_requests.approve_all'),
    },
    { to: '/hrms/my-leave', label: 'My leave', icon: Plane, show: hasPermission('leave_balances.view_own') },
    { to: '/hrms/holidays', label: 'Holidays', icon: CalendarHeart, show: hasPermission('holidays.manage') },
    { to: '/hrms/payroll/runs', label: 'Payroll months', icon: Wallet, show: hasPermission('payroll_runs.view') },
  ].filter((l) => l.show);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={[`HRMS · ${entity.code}`, ...facts.map((f) => f.text)].join(' · ')}
        title={entity.name}
        actions={switcher}
      />
      {kpis.length > 0 && (
        <KpiGrid>
          {kpis.map((k) => (
            <KpiCard
              key={k.key}
              label={k.label}
              value={k.value}
              icon={k.icon}
              tone={k.tone === 'info' ? 'brand' : (k.tone ?? 'brand')}
              to={k.to}
              hint={k.chip ? `${k.chip} of active people` : undefined}
            />
          ))}
        </KpiGrid>
      )}
      {dash.error && <Alert tone="error">{dash.error.message}</Alert>}

      {canTeam && (d ? <EntityDashboard d={d} entityId={entityId} /> : <Skeleton className="h-[220px] rounded-2xl" />)}

      <div className={`grid gap-4 md:grid-cols-2 ${summary ? 'xl:grid-cols-3' : ''}`}>
        {links.length > 0 && (
          <Panel title="Quick links">
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-1">
              {links.map((l) => (
                <li key={l.to}>
                  <Link
                    to={l.to}
                    className="group flex items-center gap-3 rounded-xl border border-line/70 px-3 py-2.5 transition-colors hover:border-primary/30 hover:bg-primary-soft/45 focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-[30px] items-center justify-center rounded-lg bg-primary-soft text-primary"
                    >
                      <l.icon className="size-4" />
                    </span>
                    <span className="flex-1 text-small font-semibold text-ink">{l.label}</span>
                    <ArrowRight
                      className="size-4 text-ink-muted transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        {summary && (
          <Panel title="HRMS set-up" description="Today, active employees only">
            <SetupProgress summary={summary} />
          </Panel>
        )}

        <Panel title="My assignments here" icon={CalendarRange}>
          {myAssignments.length === 0 ? (
            <p className="text-small text-ink-muted">
              You are not assigned to this entity; you see it as a group administrator.
            </p>
          ) : (
            <ul className="flex flex-col">
              {myAssignments.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center gap-2 border-b border-line/70 py-2.5 first:pt-0 last:border-b-0 last:pb-0"
                >
                  <span className="flex-1 text-small font-semibold text-ink tabular-nums">
                    {formatDate(a.effectiveFrom)} – {a.effectiveTo ? formatDate(a.effectiveTo) : 'open'}
                  </span>
                  {a.isPrimary && <Badge tone="primary">Primary</Badge>}
                  <Badge tone={a.current ? 'success' : 'neutral'}>{a.current ? 'Current' : 'Ended'}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** How many assigned people have HRMS turned on, and who is in no entity yet. */
function SetupProgress({ summary }) {
  const share = pct(summary.withHrmsAccess, summary.assignedEmployees);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <p className="flex items-baseline justify-between gap-2 text-small">
          <span className="font-semibold text-ink">HRMS access</span>
          <span className="font-bold text-ink tabular-nums">
            {summary.withHrmsAccess} / {summary.assignedEmployees}
          </span>
        </p>
        <ProgressBar value={share} className="mt-1.5 w-full" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-glass-line bg-surface-alt px-3 py-2.5">
          <p className="text-[20px] leading-none font-extrabold text-ink tabular-nums">{summary.assignedEmployees}</p>
          <p className="mt-1 text-caption text-ink-muted">Assigned here</p>
        </div>
        <div
          className={`rounded-xl border border-glass-line px-3 py-2.5 ${summary.unassignedEmployees > 0 ? 'tile-warning' : 'bg-surface-alt'}`}
        >
          <p className="text-[20px] leading-none font-extrabold text-ink tabular-nums">{summary.unassignedEmployees}</p>
          <p className="mt-1 text-caption text-ink-muted">Not in any entity</p>
        </div>
      </div>
      <p className="text-caption text-ink-muted">
        Assign people and turn HRMS on for them on each employee&apos;s page (Employees → a person → HRMS).
      </p>
    </div>
  );
}
