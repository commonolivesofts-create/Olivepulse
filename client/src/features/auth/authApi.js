import { apiRequest } from '../../services/apiClient.js';

export const fetchMe = () => apiRequest('/auth/me');
export const login = (email, password) => apiRequest('/auth/login', { method: 'POST', body: { email, password } });
export const logout = () => apiRequest('/auth/logout', { method: 'POST' });
export const requestPasswordReset = (email) => apiRequest('/auth/forgot-password', { method: 'POST', body: { email } });
export const resetPassword = (token, password) =>
  apiRequest('/auth/reset-password', { method: 'POST', body: { token, password } });
export const activateAccount = (token, password) =>
  apiRequest('/auth/activate', { method: 'POST', body: { token, password } });
