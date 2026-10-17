import { apiRequest } from '../../services/apiClient.js';

/** The report-based dashboard blocks for the signed-in user (D-86). */
export const fetchDashboard = (signal) => apiRequest('/reports/dashboard', { signal });
