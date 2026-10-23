import { apiRequest, apiUrl } from '../../services/apiClient.js';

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
/** "Assigned by" (D-119, D-120): { required, options } for the caller's new task in that project. */
export const fetchApproverOptions = (projectId, signal) =>
  apiRequest(`/tasks/approver-options${toQuery({ projectId })}`, { signal });
export const approveTask = (id, rowVersion) =>
  apiRequest(`/tasks/${id}/approve`, { method: 'POST', body: { rowVersion } });
export const rejectTask = (id, reason, rowVersion) =>
  apiRequest(`/tasks/${id}/reject`, { method: 'POST', body: { reason, rowVersion } });
export const resubmitTask = (id, approverEmployeeId, rowVersion) =>
  apiRequest(`/tasks/${id}/resubmit`, { method: 'POST', body: { approverEmployeeId, rowVersion } });
export const fetchTaskSettings = (signal) => apiRequest('/admin/settings/tasks', { signal });
export const saveTaskSettings = (body) => apiRequest('/admin/settings/tasks', { method: 'PUT', body });

export const createTask = (body) => apiRequest('/tasks', { method: 'POST', body });
export const updateTask = (id, body) => apiRequest(`/tasks/${id}`, { method: 'PATCH', body });
export const assignTask = (id, assigneeEmployeeId, rowVersion) =>
  apiRequest(`/tasks/${id}/assign`, { method: 'POST', body: { assigneeEmployeeId, rowVersion } });
export const transitionTask = (id, toStatus, rowVersion, reason) =>
  apiRequest(`/tasks/${id}/transition`, { method: 'POST', body: { toStatus, rowVersion, reason } });

// Stage 3C
export const fetchBoard = (params, signal) => apiRequest(`/tasks/board${toQuery(params)}`, { signal });
export const fetchTaskSummary = (signal) => apiRequest('/tasks/summary', { signal });
export const listProjectTasks = (projectId, params, signal) =>
  apiRequest(`/projects/${projectId}/tasks${toQuery(params)}`, { signal });
export const fetchProjectUpdates = (projectId, signal) => apiRequest(`/projects/${projectId}/updates`, { signal });

export const fetchComments = (taskId, signal) => apiRequest(`/tasks/${taskId}/comments`, { signal });
export const addComment = (taskId, body) => apiRequest(`/tasks/${taskId}/comments`, { method: 'POST', body: { body } });
export const editComment = (taskId, commentId, body) =>
  apiRequest(`/tasks/${taskId}/comments/${commentId}`, { method: 'PATCH', body: { body } });
export const deleteComment = (taskId, commentId) =>
  apiRequest(`/tasks/${taskId}/comments/${commentId}`, { method: 'DELETE' });

// Attachments (D-103)
const oneFile = (file) => {
  const form = new FormData();
  form.append('file', file);
  return form;
};
export const fetchTaskFiles = (taskId, signal) => apiRequest(`/tasks/${taskId}/attachments`, { signal });
/** `toCopies`: the same file also on the other copies of a task given to several people (D-118). */
export const uploadTaskFile = (taskId, file, { toCopies = false } = {}) =>
  apiRequest(`/tasks/${taskId}/attachments${toCopies ? '?copies=all' : ''}`, { method: 'POST', body: oneFile(file) });
export const removeTaskFile = (taskId, fileId, reason) =>
  apiRequest(`/tasks/${taskId}/attachments/${fileId}`, { method: 'DELETE', body: reason ? { reason } : {} });
export const taskFileUrl = (taskId, fileId) => apiUrl(`/tasks/${taskId}/attachments/${fileId}/download`);
