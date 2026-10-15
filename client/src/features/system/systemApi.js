import { apiRequest } from '../../services/apiClient.js';

/** GET /api/v1/ready — API and database readiness. */
export function fetchReadiness() {
  return apiRequest('/ready');
}
