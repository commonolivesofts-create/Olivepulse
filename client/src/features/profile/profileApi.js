import { apiRequest } from '../../services/apiClient.js';

export const fetchProfile = () => apiRequest('/me/profile');
export const updateProfile = (changes) => apiRequest('/me/profile', { method: 'PATCH', body: changes });
export const changePassword = (currentPassword, newPassword) =>
  apiRequest('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
export const fetchSessions = () => apiRequest('/auth/sessions');
export const revokeSession = (id) => apiRequest(`/auth/sessions/${id}`, { method: 'DELETE' });
export const revokeOtherSessions = () => apiRequest('/auth/sessions/revoke-others', { method: 'POST' });
