import { apiRequest } from '../../services/apiClient.js';
import { reauthHeader } from '../auth/reauthStore.js';

const toQuery = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

/** Fired on window when notifications were read, so the bell updates at once. */
export const NOTIFICATIONS_CHANGED = 'olivepulse:notifications-changed';
export const announceNotificationsChanged = () => window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));

export const listNotifications = (params, signal) => apiRequest(`/notifications/mine${toQuery(params)}`, { signal });
export const fetchUnreadCount = (signal) => apiRequest('/notifications/unread-count', { signal });
export const markRead = (id) => apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
export const markAllRead = () => apiRequest('/notifications/read-all', { method: 'POST' });

export const fetchRules = (signal) => apiRequest('/notifications/settings/rules', { signal });
export const saveRule = (eventCode, body) =>
  apiRequest(`/notifications/settings/rules/${eventCode}`, { method: 'PATCH', body });
export const fetchWorkerStatus = (signal) => apiRequest('/admin/worker-status', { signal });

// Email (4D)
export const fetchEmailSettings = (signal) => apiRequest('/admin/email-settings', { signal });
/** Needs a password confirmation token (D-15). */
export const saveEmailSettings = (body, reauthToken) =>
  apiRequest('/admin/email-settings', { method: 'PUT', body, headers: reauthHeader(reauthToken) });
export const sendTestEmail = () => apiRequest('/admin/email-settings/test', { method: 'POST' });
export const fetchEmailStatus = (signal) => apiRequest('/admin/email-status', { signal });
export const listDeliveries = (params, signal) => apiRequest(`/notifications/deliveries${toQuery(params)}`, { signal });
export const fetchPreferences = (signal) => apiRequest('/notifications/preferences', { signal });
export const savePreferences = (preferences) =>
  apiRequest('/notifications/preferences', { method: 'PUT', body: { preferences } });
