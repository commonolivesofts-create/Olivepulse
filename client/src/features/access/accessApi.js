import { apiRequest } from '../../services/apiClient.js';
import { reauthHeader } from '../auth/reauthStore.js';

export const fetchPermissionMatrix = (signal) => apiRequest('/access/permissions', { signal });

/** Needs a password confirmation token (D-15). */
export const saveRolePermissions = (roleId, permissionKeys, reauthToken) =>
  apiRequest(`/access/roles/${roleId}/permissions`, {
    method: 'PATCH',
    body: { permissionKeys },
    headers: reauthHeader(reauthToken),
  });

/** Needs a password confirmation token (D-15). */
export const changeEmployeeRole = (employeeId, roleCode, reauthToken) =>
  apiRequest(`/employees/${employeeId}/role`, {
    method: 'PATCH',
    body: { roleCode },
    headers: reauthHeader(reauthToken),
  });
