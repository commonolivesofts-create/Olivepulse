import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { requestLogger } from './middleware/requestLogger.js';
import { authenticate } from './middleware/authenticate.js';
import { csrfProtection } from './middleware/csrf.js';
import { createRateLimiters } from './middleware/rateLimits.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createSystemRouter } from './modules/system/system.routes.js';
import { createBrandingAdminRouter, createBrandingPublicRouter } from './modules/system/branding.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createProfileRouter } from './modules/profile/profile.module.js';
import { createEmployeesRouter } from './modules/employees/employees.routes.js';
import { createAccessRouter } from './modules/access/access.routes.js';
import { createProjectsRouter } from './modules/projects/projects.routes.js';
import { createTasksRouter } from './modules/tasks/tasks.routes.js';
import { createDailyReportsRouter } from './modules/dailyReports/dailyReports.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createEmailRouter } from './modules/email/email.routes.js';
import { createAuditRouter } from './modules/audit/audit.module.js';
import { createAdminSessionsRouter } from './modules/admin/sessions.module.js';
import { createReportsRouter } from './modules/reports/reports.routes.js';
import { createAttachmentsRouter } from './modules/attachments/attachments.routes.js';
import { createHrmsRouter } from './modules/hrms/hrms.routes.js';
import { createScheduleRouter } from './modules/hrms/schedule.routes.js';
import { createAttendanceRouter } from './modules/hrms/attendance.routes.js';
import { createAttendanceDaysRouter } from './modules/hrms/attendanceDays.routes.js';
import { createAttendanceImportRouter } from './modules/hrms/attendanceImport.routes.js';
import { createAttendanceMonthsRouter } from './modules/hrms/attendanceMonths.routes.js';
import { createLeaveRouter } from './modules/leave/leave.routes.js';
import { createLeaveRequestsRouter } from './modules/leave/leaveRequests.routes.js';
import { createBiometricSetupRouter } from './modules/biometric/biometricSetup.routes.js';
import { createCollectorRouter } from './modules/biometric/collector.routes.js';
import { createBiometricMonitorRouter } from './modules/biometric/biometricMonitor.routes.js';
import { createPayrollRouter } from './modules/payroll/payroll.routes.js';
import { createPayrollRulesRouter } from './modules/payroll/payrollRules.routes.js';
import { createPayrollRunsRouter } from './modules/payroll/payrollRuns.routes.js';
import { createPayrollEntriesRouter } from './modules/payroll/payrollEntries.routes.js';
import { createPayslipsRouter } from './modules/payroll/payslips.routes.js';
import { createPayrollAddonsRouter } from './modules/payroll/payrollAddons.routes.js';
import { createOrgMastersRouter } from './modules/org/orgMasters.routes.js';
import { createHrProfileRouter } from './modules/org/hrProfile.routes.js';
import { createEmployeeDocumentsRouter } from './modules/org/employeeDocuments.routes.js';
import { createGroupRouter } from './modules/org/group.routes.js';
import { createOrgImportRouter } from './modules/org/orgImport.routes.js';
import { createRequestSetupRouter } from './modules/requests/requestSetup.routes.js';
import { createHrRequestsRouter } from './modules/requests/hrRequests.routes.js';
import { createAlertsRouter } from './modules/alerts/alerts.routes.js';
import { createHrmsReportsRouter } from './modules/hrms/hrmsReports.routes.js';

/**
 * Builds the Express app without starting it, so tests can use it directly.
 * @param {{
 *   clientOrigin: string,
 *   checkDatabase: () => Promise<{ latencyMs: number }>,
 *   allowedOrigins?: string[],
 *   trustProxy?: number,
 *   rateLimits?: Partial<import('./middleware/rateLimits.js').DEFAULT_RATE_LIMITS>,
 * }} options
 */
export function createApp({
  clientOrigin,
  checkDatabase,
  allowedOrigins = [clientOrigin],
  trustProxy = 0,
  rateLimits,
}) {
  const app = express();

  app.disable('x-powered-by');
  // Needed behind a reverse proxy so req.ip is the real client address (rate limits, session records).
  app.set('trust proxy', trustProxy);
  app.use(requestLogger);
  app.use(helmet());
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const rateLimiters = createRateLimiters(rateLimits);
  const api = express.Router();
  api.use(createSystemRouter({ checkDatabase }));
  api.use(createBrandingPublicRouter());
  // Collectors authenticate with their own key and send no cookies, so they come before the browser CSRF check.
  api.use(createCollectorRouter());
  api.use(csrfProtection(allowedOrigins));
  api.use(authenticate);
  api.use(createAuthRouter({ rateLimiters }));
  api.use(createBrandingAdminRouter());
  api.use(createProfileRouter());
  api.use(createAccessRouter());
  api.use(createAuditRouter());
  api.use(createAdminSessionsRouter());
  api.use(createEmployeesRouter());
  api.use(createProjectsRouter());
  api.use(createTasksRouter());
  api.use(createDailyReportsRouter());
  api.use(createNotificationsRouter());
  api.use(createEmailRouter());
  api.use(createReportsRouter({ exportLimiter: rateLimiters.exports }));
  api.use(createAttachmentsRouter({ uploadLimiter: rateLimiters.uploads }));
  api.use(createHrmsRouter());
  api.use(createScheduleRouter());
  api.use(createAttendanceRouter());
  api.use(createAttendanceDaysRouter());
  api.use(createAttendanceImportRouter());
  api.use(createAttendanceMonthsRouter());
  api.use(createLeaveRouter());
  api.use(createLeaveRequestsRouter());
  api.use(createBiometricSetupRouter());
  api.use(createBiometricMonitorRouter());
  api.use(createPayrollRouter());
  api.use(createPayrollRulesRouter());
  api.use(createPayrollRunsRouter());
  api.use(createPayrollEntriesRouter());
  api.use(createPayslipsRouter());
  api.use(createPayrollAddonsRouter());
  api.use(createOrgMastersRouter());
  api.use(createHrProfileRouter());
  api.use(createEmployeeDocumentsRouter());
  api.use(createGroupRouter());
  api.use(createOrgImportRouter());
  api.use(createRequestSetupRouter());
  api.use(createHrRequestsRouter());
  api.use(createAlertsRouter());
  api.use(createHrmsReportsRouter());
  app.use('/api/v1', api);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
