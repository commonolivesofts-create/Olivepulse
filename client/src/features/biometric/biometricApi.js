import { apiRequest, downloadFile } from '../../services/apiClient.js';

const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  return search.toString();
};

/** Stage 9A — collectors, devices, employee device IDs. */
export const listCollectors = (signal) => apiRequest('/biometric/collectors', { signal });
export const createCollector = (body) => apiRequest('/biometric/collectors', { method: 'POST', body });
export const updateCollector = (id, body) => apiRequest(`/biometric/collectors/${id}`, { method: 'PATCH', body });
export const rotateCollectorKey = (id) => apiRequest(`/biometric/collectors/${id}/rotate-key`, { method: 'POST' });
export const revokeCollector = (id) => apiRequest(`/biometric/collectors/${id}/revoke`, { method: 'POST' });

export const listDevices = (entityId, signal) => apiRequest(`/biometric/devices?${q({ entityId })}`, { signal });
export const createDevice = (body) => apiRequest('/biometric/devices', { method: 'POST', body });
export const updateDevice = (id, body) => apiRequest(`/biometric/devices/${id}`, { method: 'PATCH', body });
export const setDeviceEntities = (id, body) => apiRequest(`/biometric/devices/${id}/entities`, { method: 'PUT', body });

export const listMappings = (params, signal) => apiRequest(`/biometric/mappings?${q(params)}`, { signal });
export const createMapping = (body) => apiRequest('/biometric/mappings', { method: 'POST', body });
export const endMapping = (id, effectiveTo) =>
  apiRequest(`/biometric/mappings/${id}/end`, { method: 'POST', body: { effectiveTo } });

/* Stage 9B — raw punch register. */
export const listRawPunches = (params, signal) => apiRequest(`/biometric/raw-punches?${q(params)}`, { signal });
export const reprocessRawPunches = (body) => apiRequest('/biometric/raw-punches/reprocess', { method: 'POST', body });

/* Stage 9C — monitoring. */
export const fetchBiometricHealth = (entityId, signal) =>
  apiRequest(`/biometric/health?${q({ entityId })}`, { signal });
export const listRecovery = (entityId, signal) => apiRequest(`/biometric/recovery?${q({ entityId })}`, { signal });
export const requestRecovery = (body) => apiRequest('/biometric/recovery', { method: 'POST', body });
export const listBatches = (params, signal) => apiRequest(`/biometric/batches?${q(params)}`, { signal });
export const fetchBiometricSettings = (signal) => apiRequest('/biometric/settings', { signal });
export const saveBiometricSettings = (body) => apiRequest('/biometric/settings', { method: 'PUT', body });
export const downloadSyncReport = (params) =>
  downloadFile(`/biometric/reports/sync?${q({ ...params, format: 'xlsx' })}`);
