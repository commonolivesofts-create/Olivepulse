import { apiRequest, apiUrl, downloadFile } from '../../services/apiClient.js';

/** HRMS foundation (Stage 7A). */
export const fetchHrmsContext = (signal) => apiRequest('/hrms/context', { signal });
export const fetchHrmsHome = (entityId, signal) => apiRequest(`/hrms/home?entityId=${entityId}`, { signal });

export const listEntities = (signal) => apiRequest('/entities', { signal });
export const fetchEntity = (id, signal) => apiRequest(`/entities/${id}`, { signal });
export const createEntity = (body) => apiRequest('/entities', { method: 'POST', body });
export const updateEntity = (id, body) => apiRequest(`/entities/${id}`, { method: 'PATCH', body });

export const fetchEmployeeHrms = (employeeId, signal) => apiRequest(`/employees/${employeeId}/hrms`, { signal });
export const saveModuleAccess = (employeeId, body) =>
  apiRequest(`/employees/${employeeId}/module-access`, { method: 'PUT', body });
export const addEntityAssignment = (employeeId, body) =>
  apiRequest(`/employees/${employeeId}/entity-assignments`, { method: 'POST', body });
export const endEntityAssignment = (assignmentId, effectiveTo) =>
  apiRequest(`/entity-assignments/${assignmentId}/end`, { method: 'POST', body: { effectiveTo } });

/* Stage 7B — shifts, assignments, holidays, schedule. */
const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  return search.toString();
};
export const listShifts = (entityId, signal) => apiRequest(`/shifts?${q({ entityId })}`, { signal });
export const fetchShift = (id, signal) => apiRequest(`/shifts/${id}`, { signal });
export const createShift = (body) => apiRequest('/shifts', { method: 'POST', body });
export const updateShift = (id, body) => apiRequest(`/shifts/${id}`, { method: 'PATCH', body });
export const makeDefaultShift = (id) => apiRequest(`/shifts/${id}/make-default`, { method: 'POST' });

export const listShiftAssignments = (params, signal) => apiRequest(`/shift-assignments?${q(params)}`, { signal });
export const assignShift = (body) => apiRequest('/shift-assignments', { method: 'POST', body });
export const bulkAssignShift = (body) => apiRequest('/shift-assignments/bulk', { method: 'POST', body });
export const endShiftAssignment = (id, effectiveTo) =>
  apiRequest(`/shift-assignments/${id}/end`, { method: 'POST', body: { effectiveTo } });
export const cancelShiftAssignment = (id) => apiRequest(`/shift-assignments/${id}/cancel`, { method: 'POST' });

export const listHolidays = (entityId, year, signal) => apiRequest(`/holidays?${q({ entityId, year })}`, { signal });
export const createHoliday = (body) => apiRequest('/holidays', { method: 'POST', body });
export const updateHoliday = (id, body) => apiRequest(`/holidays/${id}`, { method: 'PATCH', body });
export const removeHoliday = (id) => apiRequest(`/holidays/${id}`, { method: 'DELETE' });

export const fetchSchedule = (params, signal) => apiRequest(`/hrms/schedule?${q(params)}`, { signal });
export const fetchTeamSchedule = (params, signal) => apiRequest(`/hrms/schedule/team?${q(params)}`, { signal });
export const fetchEntityEmployees = (entityId, signal) =>
  apiRequest(`/hrms/entity-employees?${q({ entityId })}`, { signal });

/* Stage 7C — attendance statuses and policies. */
export const listAttendanceStatuses = (signal) => apiRequest('/attendance-statuses', { signal });
export const listPolicies = (entityId, signal) => apiRequest(`/attendance-policies?${q({ entityId })}`, { signal });
export const fetchPolicy = (id, signal) => apiRequest(`/attendance-policies/${id}`, { signal });
export const createPolicy = (body) => apiRequest('/attendance-policies', { method: 'POST', body });
export const updatePolicy = (id, body) => apiRequest(`/attendance-policies/${id}`, { method: 'PATCH', body });
export const simulatePolicy = (body) => apiRequest('/attendance-policies/simulate', { method: 'POST', body });

/* Stage 7D — attendance days. */
export const fetchRegister = (params, signal) => apiRequest(`/attendance/register?${q(params)}`, { signal });
export const fetchAttendanceDay = (params, signal) => apiRequest(`/attendance/day?${q(params)}`, { signal });
export const fetchAttendanceMonth = (params, signal) => apiRequest(`/attendance/month?${q(params)}`, { signal });
export const fetchAttendanceTeamMonth = (params, signal) =>
  apiRequest(`/attendance/team-month?${q(params)}`, { signal });
export const saveDayPunches = (body) => apiRequest('/attendance/day/punches', { method: 'PUT', body });
export const recalculateAttendance = (body) => apiRequest('/attendance/recalculate', { method: 'POST', body });

/* Stage 7E — Excel attendance import. */
export const downloadImportTemplate = (entityId) => downloadFile(`/attendance-imports/template?${q({ entityId })}`);
export const listImports = (entityId, signal) => apiRequest(`/attendance-imports?${q({ entityId })}`, { signal });
export const fetchImport = (id, signal) => apiRequest(`/attendance-imports/${id}`, { signal });
export const uploadImport = (entityId, reason, file) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest(`/attendance-imports?${q({ entityId, reason })}`, { method: 'POST', body });
};
export const submitImport = (id) => apiRequest(`/attendance-imports/${id}/submit`, { method: 'POST' });
export const decideImport = (id, decision, remark) =>
  apiRequest(`/attendance-imports/${id}/decide`, { method: 'POST', body: { decision, remark: remark || undefined } });
export const downloadImportProblems = (id) => downloadFile(`/attendance-imports/${id}/problems`);

/* Stage 7F — month approval, processing, reports. */
export const listMonths = (entityId, year, signal) =>
  apiRequest(`/attendance/months?${q({ entityId, year })}`, { signal });
export const fetchMonthStatus = (entityId, month, signal) =>
  apiRequest(`/attendance/months/status?${q({ entityId, month })}`, { signal });
export const monthAction = (action, body) => apiRequest(`/attendance/months/${action}`, { method: 'POST', body });
export const fetchProcessing = (signal) => apiRequest('/attendance/processing', { signal });
export const saveProcessing = (nightlyEnabled) =>
  apiRequest('/attendance/processing/settings', { method: 'PUT', body: { nightlyEnabled } });
export const fetchAttendanceReport = (kind, params, signal) =>
  apiRequest(`/attendance/reports/${kind}?${q(params)}`, { signal });
export const downloadAttendanceReport = (kind, params) =>
  downloadFile(`/attendance/reports/${kind}?${q({ ...params, format: 'xlsx' })}`);

/** Stage 10F — the entity logo printed on payslips. */
export const uploadEntityLogo = (id, file) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest(`/entities/${id}/logo`, { method: 'PUT', body });
};
export const entityLogoUrl = (id, version = '') => apiUrl(`/entities/${id}/logo${version ? `?v=${version}` : ''}`);
