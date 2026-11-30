import { useCallback } from 'react';
import { useApiData } from '../../hooks/useApiData.js';
import { apiRequest } from '../../services/apiClient.js';
import { useAuth } from '../auth/authContext.js';
import { listMyApprovals } from '../requests/requestsApi.js';

const skip = () => Promise.resolve({ data: null });

/**
 * The data behind the HR part of Home (Grove, Stage 16D): the entity HRMS dashboard, open operational alerts and
 * the approvals waiting for this person — requests the app already makes on other pages. A source the person may
 * not see is not requested (its data stays null).
 * @param {string} entityId  the active entity (useActiveEntity)
 */
export function useHrToday(entityId) {
  const { hasPermission } = useAuth();
  const canAlerts = hasPermission('alerts.view');
  const canApprove = ['hr_requests.approve', 'leave_requests.approve', 'leave_requests.approve_all'].some((p) =>
    hasPermission(p),
  );
  const loadDashboard = useCallback(
    (signal) => (entityId ? apiRequest(`/hrms/dashboard?entityId=${entityId}`, { signal }) : skip()),
    [entityId],
  );
  const loadAlerts = useCallback((signal) => (canAlerts ? apiRequest('/alerts', { signal }) : skip()), [canAlerts]);
  const loadApprovals = useCallback((signal) => (canApprove ? listMyApprovals({}, signal) : skip()), [canApprove]);
  const dashboard = useApiData(loadDashboard);
  const alerts = useApiData(loadAlerts);
  const approvals = useApiData(loadApprovals);
  return { dashboard, alerts, approvals, canApprove, canAlerts };
}
