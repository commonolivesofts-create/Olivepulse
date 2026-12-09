import { useCallback, useState } from 'react';
import { Alert } from '../../../components/ui/Alert.jsx';
import { HeroKpiRow, HeroStat } from '../../../components/ui/HeroStat.jsx';
import { KpiCard } from '../../../components/ui/KpiCard.jsx';
import { LinkButton } from '../../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../../components/ui/PageHeader.jsx';
import { greetingFor } from '../../../components/ui/greeting.js';
import { useApiData } from '../../../hooks/useApiData.js';
import { useDocumentTitle } from '../../../hooks/useDocumentTitle.js';
import { useAuth } from '../../auth/authContext.js';
import { EntitySwitcher } from '../../hrms/EntitySwitcher.jsx';
import { useActiveEntity } from '../../hrms/useActiveEntity.js';
import { listMyApprovals } from '../../requests/requestsApi.js';
import { EmployeeMonthReport } from '../EmployeeMonthReport.jsx';
import {
  forgetCached,
  localIso,
  pct,
  presenceParts,
  useHrDashboard,
  useMonthOverview,
  useMonthsByDate,
  useTeamLeave,
} from '../overview/overviewData.js';
import {
  CheckInFlow,
  DensityHeatmap,
  LiveTicker,
  NeedsDecision,
  OutToday,
  RateCard,
} from './AttendanceDashboardParts.jsx';

/*
 * Stage 21A — the Attendance & HR dashboard after the v2 mockup (plan: docs/architecture/stage-21-plan.md):
 *   LIVE marquee · Present right now (hero) + Late arrivals, On leave, Absent · Check-in flow + Attendance rate ·
 *   Needs your decision, Out today, Attendance density · every employee's month (kept from before).
 * Real data only: /hrms/dashboard (today, arrivals, recentPunches, trend), /hrms/dashboard/month (rate,
 * departments, byDate for 5 months), /my-approvals, /leave/requests.
 */

const monthLong = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const dayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const STACK2 = 'grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]';
const STACK3 = 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,1.1fr)]';
/** Change between the last two values of a series (yesterday → today), or null. */
const lastChange = (series) => (series.length >= 2 ? series.at(-1) - series.at(-2) : null);

export function AttendanceDashboard() {
  useDocumentTitle('Attendance & HR');
  const { me, hasPermission } = useAuth();
  const canLeave = hasPermission('leave_requests.view_team') || hasPermission('leave_requests.approve_all');
  const canDecide =
    hasPermission('hr_requests.approve') ||
    hasPermission('leave_requests.approve') ||
    hasPermission('leave_requests.approve_all');
  const today = localIso(new Date());
  const entity = useActiveEntity(true);
  const entityId = entity.entityId || null;
  const hr = useHrDashboard(entityId);
  const [month, setMonth] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
  const overview = useMonthOverview(entityId, month.year, month.month);
  const thisMonth = useMonthOverview(entityId, Number(today.slice(0, 4)), Number(today.slice(5, 7)));
  const density = useMonthsByDate(entityId, today, 5);
  const leave = useTeamLeave(entityId, canLeave, today);
  const loadApprovals = useCallback(
    (signal) => (canDecide && entityId ? listMyApprovals({ entityId }, signal) : Promise.resolve({ data: null })),
    [canDecide, entityId],
  );
  const approvals = useApiData(loadApprovals);

  const h = hr.data;
  const parts = h ? presenceParts(h) : null;
  const present = h ? h.today.present + h.today.halfDay : null;
  const dayLink = `/hrms/attendance/day?entityId=${entityId}&date=${h?.date ?? today}`;
  const trend = h?.trend ?? [];
  const lateChange = lastChange(trend.map((t) => t.late));
  const leaveChange = lastChange(trend.map((t) => t.onLeave));
  const absentChange = lastChange(trend.map((t) => t.absent));
  const backTomorrow = (leave.data ?? []).filter((r) => r.status === 'APPROVED' && r.toDate === today).length;

  const periodOptions = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1);
    return { value: `${d.getFullYear()}-${d.getMonth() + 1}`, label: monthLong.format(d) };
  });

  const afterDecision = () => {
    forgetCached('/hrms/dashboard');
    hr.reload();
    approvals.reload();
    leave.reload();
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        eyebrow={`Attendance & HR · ${dayLong.format(new Date())}`}
        title={`${greetingFor(new Date().getHours())}, ${me.employee.displayName.split(' ')[0]}`}
        scope={h ? `${h.entity.name} · ${h.people.active === 1 ? '1 person' : `${h.people.active} people`}` : undefined}
        actions={
          <>
            {entity.context?.entities?.length > 1 && (
              <EntitySwitcher context={entity.context} entityId={entity.entityId} onChange={entity.setEntityId} />
            )}
            <LinkButton to={dayLink} variant="ink" icon="fingerprint">
              Today&apos;s attendance
            </LinkButton>
          </>
        }
      />
      {(hr.error || entity.error) && <Alert tone="error">{(hr.error ?? entity.error).message}</Alert>}

      <LiveTicker punches={h?.recentPunches} />

      <HeroKpiRow>
        <HeroStat
          label="Present right now"
          chip={h && h.people.active ? `${pct(present, h.people.active)}%` : undefined}
          value={present}
          total={h ? h.people.active : null}
          to={dayLink}
          parts={
            parts
              ? [
                  { key: 'onTime', label: 'On time', value: parts.onTime },
                  { key: 'late', label: 'Late', value: parts.late },
                  { key: 'leave', label: 'Leave', value: parts.leave },
                  { key: 'absent', label: 'Absent', value: parts.absent },
                ]
              : []
          }
        />
        <KpiCard
          className="op-up"
          label="Late arrivals"
          value={h ? h.today.late : null}
          icon="schedule"
          tone="warning"
          to={dayLink}
          hint={
            h?.today.lateAvgMinutes ? `Avg. ${h.today.lateAvgMinutes} min past grace` : 'Nobody past the grace period'
          }
          delta={
            lateChange === null ? undefined : { value: lateChange, unit: '', goodWhen: 'down', label: 'vs yesterday' }
          }
        />
        <KpiCard
          className="op-up"
          label="On leave"
          value={h ? h.today.onLeave : null}
          icon="beach_access"
          tone="neutral"
          to="/hrms/leave/calendar"
          hint={backTomorrow ? `${backTomorrow} back tomorrow` : 'Approved leave today'}
          delta={
            leaveChange === null ? undefined : { value: leaveChange, unit: '', goodWhen: 'down', label: 'vs yesterday' }
          }
        />
        <KpiCard
          className="op-up"
          label="Absent"
          value={h ? h.today.absent : null}
          icon="person_off"
          tone="danger"
          to={dayLink}
          hint="No check-in, no request"
          delta={
            absentChange === null
              ? undefined
              : { value: absentChange, unit: '', goodWhen: 'down', label: 'vs yesterday' }
          }
        />
      </HeroKpiRow>

      <div className={STACK2}>
        <CheckInFlow today={h?.today} loading={hr.loading || entity.loading} />
        <RateCard
          overview={thisMonth.data}
          loading={thisMonth.loading}
          monthName={monthLong.format(new Date(`${today}T12:00:00`))}
        />
      </div>

      <div className={STACK3}>
        {canDecide ? (
          <NeedsDecision items={approvals.data} loading={approvals.loading} onDecided={afterDecision} />
        ) : null}
        {canLeave && <OutToday rows={leave.data} loading={leave.loading || entity.loading} today={today} />}
        <DensityHeatmap byDate={density.data?.byDate} loading={density.loading} today={today} />
      </div>

      {overview.data?.noShiftDays > 0 && (
        <Alert tone="warning">
          {overview.data.noShiftDays} day(s) this month have no shift, so weekly offs count as working days. Set up
          shifts to make the month exact.
        </Alert>
      )}
      {overview.data && (
        <EmployeeMonthReport
          data={overview.data}
          period={`${month.year}-${month.month}`}
          periodOptions={periodOptions}
          onPeriod={(value) => {
            const [y, m] = value.split('-').map(Number);
            setMonth({ year: y, month: m });
          }}
        />
      )}
    </div>
  );
}
