import { apiRequest } from '../../services/apiClient.js';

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
