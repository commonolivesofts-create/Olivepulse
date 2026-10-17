import { apiRequest } from '../../services/apiClient.js';
import { reauthHeader } from './reauthStore.js';

export const fetchMe = () => apiRequest('/auth/me');
export const login = (email, password) => apiRequest('/auth/login', { method: 'POST', body: { email, password } });
export const logout = () => apiRequest('/auth/logout', { method: 'POST' });
export const requestPasswordReset = (email) => apiRequest('/auth/forgot-password', { method: 'POST', body: { email } });
export const resetPassword = (token, password) =>
  apiRequest('/auth/reset-password', { method: 'POST', body: { token, password } });
export const activateAccount = (token, password) =>
  apiRequest('/auth/activate', { method: 'POST', body: { token, password } });

// Two-step sign-in (5D-1)
export const verifyMfa = (challenge, code) =>
  apiRequest('/auth/mfa/verify', { method: 'POST', body: { challenge, code } });
export const fetchMfaStatus = (signal) => apiRequest('/auth/mfa', { signal });
export const startMfaSetup = (reauthToken) =>
  apiRequest('/auth/mfa/setup', { method: 'POST', headers: reauthHeader(reauthToken) });
export const confirmMfa = (code) => apiRequest('/auth/mfa/confirm', { method: 'POST', body: { code } });
export const disableMfa = (code, reauthToken) =>
  apiRequest('/auth/mfa/disable', { method: 'POST', body: { code }, headers: reauthHeader(reauthToken) });
export const replaceRecoveryCodes = (code, reauthToken) =>
  apiRequest('/auth/mfa/recovery-codes', { method: 'POST', body: { code }, headers: reauthHeader(reauthToken) });
