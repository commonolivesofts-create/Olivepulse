import { useApiData } from '../../hooks/useApiData.js';
import { fetchDashboardShared } from './homeApi.js';

const load = () => fetchDashboardShared();
const skip = () => Promise.resolve({ data: null });

/**
 * The report-based dashboard answer (D-86), shared by every Home section: one request per page load
 * (homeApi.fetchDashboardShared), so the numbers in the header, the vitals and the details always agree.
 * Without report access (`enabled` false) nothing is requested and data stays null.
 * @param {boolean} [enabled]
 * @returns {{ data: object | null, error: Error | null, loading: boolean }}
 */
export function useDashboard(enabled = true) {
  const { data, error, loading } = useApiData(enabled ? load : skip);
  return { data, error, loading };
}

export const OPEN_STATUSES = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW'];
export const custom = (from, to) => `period=custom&from=${from}&to=${to}`;
export const openCount = (tasks) => OPEN_STATUSES.reduce((sum, s) => sum + (tasks.byStatus[s] ?? 0), 0);
