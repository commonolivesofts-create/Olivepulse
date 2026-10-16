import { useCallback } from 'react';
import { LATEST, RecordHistory } from './RecordHistory.jsx';
import { fetchEmployeeAudit } from './auditApi.js';

/** History of one employee (their employee record and their login). */
export function EmployeeHistory({ employeeId, className }) {
  const load = useCallback((signal) => fetchEmployeeAudit(employeeId, { limit: LATEST }, signal), [employeeId]);
  return <RecordHistory load={load} fullHistoryTo={`/admin/audit?employeeId=${employeeId}`} className={className} />;
}
