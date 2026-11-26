import { apiRequest } from '../../services/apiClient.js';

const q = (params) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  return search.toString();
};

/** Stage 10A — salary components and structures. */
export const listSalaryComponents = (entityId, signal) =>
  apiRequest(`/payroll/components?${q({ entityId })}`, { signal });
export const createSalaryComponent = (body) => apiRequest('/payroll/components', { method: 'POST', body });
export const updateSalaryComponent = (id, body) => apiRequest(`/payroll/components/${id}`, { method: 'PATCH', body });
export const listSalaryStructures = (entityId, signal) =>
  apiRequest(`/payroll/structures?${q({ entityId })}`, { signal });
export const createSalaryStructure = (body) => apiRequest('/payroll/structures', { method: 'POST', body });
export const updateSalaryStructure = (id, body) => apiRequest(`/payroll/structures/${id}`, { method: 'PATCH', body });
export const previewSalaryStructure = (id, gross, signal) =>
  apiRequest(`/payroll/structures/${id}/preview?${q({ gross })}`, { signal });

/** Stage 10A — employee salaries, holds and payroll profiles. */
export const listSalaries = (entityId, signal) => apiRequest(`/payroll/salaries?${q({ entityId })}`, { signal });
export const listPendingSalaries = (entityId, signal) =>
  apiRequest(`/payroll/salaries/pending?${q({ entityId })}`, { signal });
export const fetchEmployeeSalary = (employeeId, entityId, signal) =>
  apiRequest(`/payroll/salaries/${employeeId}?${q({ entityId })}`, { signal });
export const proposeSalary = (body) => apiRequest('/payroll/salaries', { method: 'POST', body });
export const decideSalary = (id, body) => apiRequest(`/payroll/salaries/${id}/decision`, { method: 'POST', body });
export const holdSalary = (body) => apiRequest('/payroll/holds', { method: 'POST', body });
export const releaseSalaryHold = (id, body) => apiRequest(`/payroll/holds/${id}/release`, { method: 'POST', body });
export const savePayrollProfile = (employeeId, body) =>
  apiRequest(`/payroll/profiles/${employeeId}`, { method: 'PUT', body });

/** Stage 10B — payroll rules: settings, statutory rules, penalty rules, adjustment types. */
const rules = (path) => ({
  list: (entityId, signal) => apiRequest(`/payroll/${path}?${q({ entityId })}`, { signal }),
  create: (body) => apiRequest(`/payroll/${path}`, { method: 'POST', body }),
  update: (id, body) => apiRequest(`/payroll/${path}/${id}`, { method: 'PATCH', body }),
});
export const payrollSettingsApi = rules('settings');
export const statutoryRulesApi = rules('statutory-rules');
export const penaltyRulesApi = rules('penalty-rules');
export const adjustmentTypesApi = rules('adjustment-types');

/** Stage 10C — payroll months, readiness, calculation. */
export const listPayrollRuns = (entityId, signal) => apiRequest(`/payroll/runs?${q({ entityId })}`, { signal });
export const createPayrollRun = (body) => apiRequest('/payroll/runs', { method: 'POST', body });
export const fetchPayrollRun = (id, signal) => apiRequest(`/payroll/runs/${id}`, { signal });
export const fetchPayrollReadiness = (id, signal) => apiRequest(`/payroll/runs/${id}/readiness`, { signal });
export const calculatePayrollRun = (id) => apiRequest(`/payroll/runs/${id}/calculate`, { method: 'POST' });
export const fetchPayrollPerson = (id, employeeId, signal) =>
  apiRequest(`/payroll/runs/${id}/employees/${employeeId}`, { signal });
