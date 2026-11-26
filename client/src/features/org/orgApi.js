import { apiRequest, downloadFile } from '../../services/apiClient.js';

const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  return search.toString();
};

/** Stage 11A — organisation masters (one set of calls for every list). */
export const listOrgMaster = (kind, params, signal) => apiRequest(`/org/${kind}?${q(params)}`, { signal });
export const createOrgMaster = (kind, body) => apiRequest(`/org/${kind}`, { method: 'POST', body });
export const updateOrgMaster = (kind, id, body) => apiRequest(`/org/${kind}/${id}`, { method: 'PATCH', body });

/** Stage 11B — the employee HR profile. */
export const fetchHrProfile = (employeeId, signal) => apiRequest(`/employees/${employeeId}/hr-profile`, { signal });
export const savePersonalProfile = (employeeId, body) =>
  apiRequest(`/employees/${employeeId}/personal-profile`, { method: 'PUT', body });
export const addEmploymentRecord = (employeeId, body) =>
  apiRequest(`/employees/${employeeId}/employment-records`, { method: 'POST', body });

/** Stage 11C — employee documents. */
export const fetchEmployeeDocuments = (employeeId, signal) =>
  apiRequest(`/employees/${employeeId}/documents`, { signal });
export const uploadEmployeeDocument = (employeeId, file, fields) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined && value !== null && value !== '') body.append(key, String(value));
  }
  body.append('file', file);
  return apiRequest(`/employees/${employeeId}/documents`, { method: 'POST', body });
};
export const reviewEmployeeDocument = (id, decision, reason) =>
  apiRequest(`/employee-documents/${id}/review`, { method: 'POST', body: { decision, reason: reason || undefined } });
export const removeEmployeeDocument = (id, reason) =>
  apiRequest(`/employee-documents/${id}`, { method: 'DELETE', body: { reason } });
export const downloadEmployeeDocument = (id) => downloadFile(`/employee-documents/${id}/file`);
export const fetchExpiringDocuments = (params, signal) =>
  apiRequest(`/employee-documents/expiring?${q(params)}`, { signal });

/** Stage 11D — group, entity statutory profile and financial year, import. */
export const fetchGroupProfile = (signal) => apiRequest('/group/profile', { signal });
export const saveGroupProfile = (body) => apiRequest('/group/profile', { method: 'PUT', body });
export const fetchGroupOverview = (signal) => apiRequest('/group/overview', { signal });
export const fetchStatutory = (entityId, signal) => apiRequest(`/entities/${entityId}/statutory`, { signal });
export const saveStatutory = (entityId, body) => apiRequest(`/entities/${entityId}/statutory`, { method: 'PUT', body });
export const fetchFinancialYears = (entityId, signal) =>
  apiRequest(`/entities/${entityId}/financial-years`, { signal });
export const addFinancialYear = (entityId, body) =>
  apiRequest(`/entities/${entityId}/financial-years`, { method: 'POST', body });
export const downloadImportTemplate = (type) => downloadFile(`/org-imports/template?${q({ type })}`);
export const runOrgImport = (file, fields) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.append(key, String(value));
  body.append('file', file);
  return apiRequest('/org-imports', { method: 'POST', body });
};
