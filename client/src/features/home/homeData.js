import { useApiData } from '../../hooks/useApiData.js';
import { fetchMyDays, fetchTeamSummary } from '../dailyReports/dailyReportsApi.js';
import { fetchSummary as fetchEmployeeSummary } from '../employees/employeesApi.js';
import { fetchEmailStatus, fetchWorkerStatus } from '../notifications/notificationsApi.js';
import { fetchSessions } from '../profile/profileApi.js';
import { fetchTaskSummary } from '../tasks/tasksApi.js';

/**
 * The Home page's data sources, each loaded once by the section that shows it. Without permission
 * (`enabled` false) nothing is requested. All of these are the same requests Home made before the redesign.
 */
const skip = () => Promise.resolve({ data: null });
const loaders = {
  days: (signal) => fetchMyDays({}, signal),
  team: (signal) => fetchTeamSummary(signal),
  tasks: (signal) => fetchTaskSummary(signal),
  employees: (signal) => fetchEmployeeSummary(signal),
  worker: (signal) => fetchWorkerStatus(signal),
  email: (signal) => fetchEmailStatus(signal),
  sessions: () => fetchSessions(),
};

/** @param {keyof loaders} source @param {boolean} [enabled] */
export function useHomeData(source, enabled = true) {
  return useApiData(enabled ? loaders[source] : skip);
}
