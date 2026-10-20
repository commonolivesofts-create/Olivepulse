import { apiRequest } from '../../services/apiClient.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

export const listProjects = (params, signal) => apiRequest(`/projects${toQuery(params)}`, { signal });
export const fetchProject = (id, signal) => apiRequest(`/projects/${id}`, { signal });
export const fetchNextProjectCode = (signal) => apiRequest('/projects/next-code', { signal });

export const createProject = (body) => apiRequest('/projects', { method: 'POST', body });
export const updateProject = (id, body) => apiRequest(`/projects/${id}`, { method: 'PATCH', body });
export const fetchSubProjectLeadOptions = (parentId, signal) =>
  apiRequest(`/projects/${parentId}/sub-project-lead-options`, { signal });
export const createSubProject = (parentId, body) =>
  apiRequest(`/projects/${parentId}/sub-projects`, { method: 'POST', body });
export const archiveProject = (id) => apiRequest(`/projects/${id}/archive`, { method: 'POST' });
export const restoreProject = (id) => apiRequest(`/projects/${id}/restore`, { method: 'POST' });

export const fetchMemberOptions = (id, signal) => apiRequest(`/projects/${id}/member-options`, { signal });
export const addProjectMember = (id, employeeId, memberRole) =>
  apiRequest(`/projects/${id}/members`, { method: 'POST', body: { employeeId, memberRole } });
export const changeProjectMemberRole = (id, employeeId, memberRole) =>
  apiRequest(`/projects/${id}/members/${employeeId}`, { method: 'PATCH', body: { memberRole } });
export const removeProjectMember = (id, employeeId) =>
  apiRequest(`/projects/${id}/members/${employeeId}`, { method: 'DELETE' });
