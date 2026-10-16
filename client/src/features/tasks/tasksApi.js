import { apiRequest } from '../../services/apiClient.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const listTasks = (params, signal) => apiRequest(`/tasks${toQuery(params)}`, { signal });
export const fetchTask = (id, signal) => apiRequest(`/tasks/${id}`, { signal });
export const fetchTaskActivity = (id, signal) => apiRequest(`/tasks/${id}/activity`, { signal });
export const fetchAssigneeOptions = (projectId, signal) =>
  apiRequest(`/tasks/assignee-options${toQuery({ projectId })}`, { signal });
export const fetchTaskProjectOptions = (signal) => apiRequest('/tasks/project-options', { signal });

export const createTask = (body) => apiRequest('/tasks', { method: 'POST', body });
export const updateTask = (id, body) => apiRequest(`/tasks/${id}`, { method: 'PATCH', body });
export const assignTask = (id, assigneeEmployeeId, rowVersion) =>
  apiRequest(`/tasks/${id}/assign`, { method: 'POST', body: { assigneeEmployeeId, rowVersion } });
export const transitionTask = (id, toStatus, rowVersion, reason) =>
  apiRequest(`/tasks/${id}/transition`, { method: 'POST', body: { toStatus, rowVersion, reason } });
