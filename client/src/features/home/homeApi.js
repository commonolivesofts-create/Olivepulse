import { apiRequest } from '../../services/apiClient.js';

/** The report-based dashboard blocks for the signed-in user (D-86). */
export const fetchDashboard = (signal) => apiRequest('/reports/dashboard', { signal });

/**
 * The same request shared by the KPI row and the dashboard blocks of one page (design only: the KPI row adds no
 * new request). A request still in flight, or answered in the last 2 seconds, is reused.
 */
let shared = null;
export const fetchDashboardShared = () => {
  if (!shared) {
    shared = fetchDashboard().finally(() => setTimeout(() => (shared = null), 2000));
  }
  return shared;
};
