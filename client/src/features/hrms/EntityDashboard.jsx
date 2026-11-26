import { useCallback } from 'react';
import { Activity, CalendarHeart, Inbox, Wallet } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatDate, formatMoney } from '../../utils/format.js';

/** The entity HRMS dashboard (Stage 14A, row 170): today for the people the viewer looks after. */
export function EntityDashboard({ entityId }) {
  const load = useCallback((signal) => apiRequest(`/hrms/dashboard?entityId=${entityId}`, { signal }), [entityId]);
  const { data: d, error, loading } = useApiData(load);
  if (loading && !d) return <Spinner />;
  if (error) return <Alert tone="error">{error.message}</Alert>;
  if (!d) return null;
  return (
    <>
      <Panel
        title="Today"
        description={`${formatDate(d.date)} · ${d.people.active} active people (${d.people.inactive} inactive). Days count once calculated.`}
        icon={Activity}
        className="lg:col-span-2"
      >
        <StatGrid
          columns={4}
          items={[
            { label: 'Present', value: d.today.present, tone: 'success', to: '/hrms/attendance' },
            { label: 'Half day', value: d.today.halfDay },
            { label: 'Absent', value: d.today.absent, tone: 'danger' },
            { label: 'On leave', value: d.today.onLeave },
            { label: 'Late', value: d.today.late, tone: 'warning' },
            { label: 'Missing punch', value: d.today.missingPunch, tone: 'warning' },
            { label: 'Waiting for review', value: d.today.pendingReview, tone: 'warning' },
            { label: 'Not calculated yet', value: Math.max(0, d.people.active - d.today.recorded) },
          ]}
        />
      </Panel>
      <Panel title="Waiting" icon={Inbox}>
        <StatGrid
          columns={2}
          items={[
            { label: 'HR requests', value: d.waiting.requests, tone: 'warning', to: '/hrms/request-register' },
            { label: 'Leave requests', value: d.waiting.leave, tone: 'warning', to: '/hrms/leave/approvals' },
          ]}
        />
      </Panel>
      <Panel title="Holidays, next 30 days" icon={CalendarHeart}>
        {d.holidays.length === 0 ? (
          <p className="text-small text-ink-muted">No holidays in the next 30 days.</p>
        ) : (
          <ul className="divide-y divide-line">
            {d.holidays.map((h) => (
              <li key={h.date} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                <span className="text-ink">{h.name}</span>
                <span className="font-mono text-small text-ink-muted">{formatDate(h.date)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {d.payroll && (
        <Panel title="Latest payroll" icon={Wallet} className="lg:col-span-2">
          <DetailList
            items={[
              { label: 'Month', value: d.payroll.periodMonth },
              { label: 'Status', value: <Badge>{d.payroll.status}</Badge> },
              { label: 'People', value: d.payroll.people },
              { label: 'Gross', value: formatMoney(d.payroll.gross) },
              { label: 'Net pay', value: formatMoney(d.payroll.netPay) },
            ]}
          />
        </Panel>
      )}
    </>
  );
}
