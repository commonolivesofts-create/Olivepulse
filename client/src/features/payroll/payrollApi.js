import { apiRequest, apiUrl, downloadFile } from '../../services/apiClient.js';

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

/** Stage 10D — penalties, adjustments (incl. Excel import) and loans. */
export const listPenalties = (entityId, signal) => apiRequest(`/payroll/penalties?${q({ entityId })}`, { signal });
export const proposePenalty = (body) => apiRequest('/payroll/penalties', { method: 'POST', body });
export const decidePenalty = (id, body) => apiRequest(`/payroll/penalties/${id}/decision`, { method: 'POST', body });
export const amendPenalty = (id, body) => apiRequest(`/payroll/penalties/${id}/amend`, { method: 'POST', body });
export const reversePenalty = (id, body) => apiRequest(`/payroll/penalties/${id}/reverse`, { method: 'POST', body });
export const attachPenaltyFile = (id, file) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest(`/payroll/penalties/${id}/attachments`, { method: 'POST', body });
};
export const penaltyFileUrl = (id, fileId) => apiUrl(`/payroll/penalties/${id}/attachments/${fileId}`);
export const listAdjustments = (entityId, periodMonth, signal) =>
  apiRequest(`/payroll/adjustments?${q({ entityId, periodMonth })}`, { signal });
export const createAdjustment = (body) => apiRequest('/payroll/adjustments', { method: 'POST', body });
export const decideAdjustments = (body) => apiRequest('/payroll/adjustments/decision', { method: 'POST', body });
export const cancelAdjustment = (id, body) => apiRequest(`/payroll/adjustments/${id}/cancel`, { method: 'POST', body });
export const importAdjustments = ({ entityId, adjustmentTypeId, periodMonth, file }) => {
  const body = new FormData();
  body.append('entityId', String(entityId));
  body.append('adjustmentTypeId', String(adjustmentTypeId));
  body.append('periodMonth', periodMonth);
  body.append('file', file);
  return apiRequest('/payroll/adjustments/import', { method: 'POST', body });
};
export const listLoans = (entityId, signal) => apiRequest(`/payroll/loans?${q({ entityId })}`, { signal });
export const createLoan = (body) => apiRequest('/payroll/loans', { method: 'POST', body });
export const decideLoan = (id, body) => apiRequest(`/payroll/loans/${id}/decision`, { method: 'POST', body });

/** Stage 10E — compare, approve, lock, reopen, register. */
export const fetchPayrollCompare = (id, signal) => apiRequest(`/payroll/runs/${id}/compare`, { signal });
export const approvePayrollRun = (id, body) => apiRequest(`/payroll/runs/${id}/approve`, { method: 'POST', body });
export const lockPayrollRun = (id, body) => apiRequest(`/payroll/runs/${id}/lock`, { method: 'POST', body });
export const reopenPayrollRun = (id, body) => apiRequest(`/payroll/runs/${id}/reopen`, { method: 'POST', body });
export const downloadPayrollRegister = (id) => downloadFile(`/payroll/runs/${id}/register?format=xlsx`);

/** Stage 10F — payslips, payments, my payroll. */
export const fetchRunPayslips = (id, signal) => apiRequest(`/payroll/runs/${id}/payslips`, { signal });
export const publishPayslips = (id, body = {}) =>
  apiRequest(`/payroll/runs/${id}/payslips/publish`, { method: 'POST', body });
export const withdrawPayslip = (id, body) => apiRequest(`/payroll/payslips/${id}/withdraw`, { method: 'POST', body });
export const downloadPayslip = (id) => downloadFile(`/payroll/payslips/${id}/file`);
export const setPayments = (id, body) => apiRequest(`/payroll/runs/${id}/payments`, { method: 'PUT', body });
export const fetchMyPayroll = (signal) => apiRequest('/me/payroll', { signal });
export const fetchMyPayrollMonth = (id, signal) => apiRequest(`/me/payroll/${id}`, { signal });
export const downloadMyPayslip = (id) => downloadFile(`/me/payslips/${id}/file`);

/** Stage 10G — queries, bank export, reconciliation, full and final settlement. */
export const fetchMyQueries = (signal) => apiRequest('/me/payroll-queries', { signal });
export const raiseQuery = (body) => apiRequest('/me/payroll-queries', { method: 'POST', body });
export const listQueries = (entityId, signal) => apiRequest(`/payroll/queries?${q({ entityId })}`, { signal });
export const respondQuery = (id, body) => apiRequest(`/payroll/queries/${id}/respond`, { method: 'POST', body });
export const listBankExports = (runId, signal) => apiRequest(`/payroll/runs/${runId}/bank-exports`, { signal });
export const createBankExport = (runId, body) =>
  apiRequest(`/payroll/runs/${runId}/bank-exports`, { method: 'POST', body });
export const downloadBankExport = (id) => downloadFile(`/payroll/bank-exports/${id}/file`);
export const cancelBankExport = (id) => apiRequest(`/payroll/bank-exports/${id}/cancel`, { method: 'POST' });
export const fetchReconciliation = (runId, signal) => apiRequest(`/payroll/runs/${runId}/reconciliation`, { signal });
export const listSettlements = (entityId, signal) => apiRequest(`/payroll/settlements?${q({ entityId })}`, { signal });
export const fetchSettlementBalances = (params, signal) =>
  apiRequest(`/payroll/settlements/balances?${q(params)}`, { signal });
export const createSettlement = (body) => apiRequest('/payroll/settlements', { method: 'POST', body });
export const updateSettlement = (id, body) => apiRequest(`/payroll/settlements/${id}`, { method: 'PUT', body });
export const decideSettlement = (id, body) =>
  apiRequest(`/payroll/settlements/${id}/decision`, { method: 'POST', body });
