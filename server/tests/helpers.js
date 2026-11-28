import { loginThrottle } from '../src/services/loginThrottle.service.js';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize, Employee, User, Role, UserRole } from '../src/database/models/index.js';
import { hashPassword } from '../src/services/password.service.js';
import { sentMail } from '../src/services/mail/mail.service.js';
import * as accessCatalogSeeder from '../src/database/seeders/20261015140000-access-catalog.js';
import * as projectsCatalogSeeder from '../src/database/seeders/20261016110100-projects-catalog.js';
import * as tasksCatalogSeeder from '../src/database/seeders/20261016150100-tasks-catalog.js';
import * as commentsCatalogSeeder from '../src/database/seeders/20261016170100-task-comments-catalog.js';
import * as dailyReportingCatalogSeeder from '../src/database/seeders/20261016190100-daily-reporting-catalog.js';
import * as oversightCatalogSeeder from '../src/database/seeders/20261016210100-daily-report-oversight-catalog.js';
import * as notificationsCatalogSeeder from '../src/database/seeders/20261016230100-notifications-catalog.js';
import * as emailCatalogSeeder from '../src/database/seeders/20261016235100-email-catalog.js';
import * as freezeCatalogSeeder from '../src/database/seeders/20261017090100-compliance-freeze-catalog.js';
import * as reportsCatalogSeeder from '../src/database/seeders/20261017100100-reports-catalog.js';
import * as mfaCatalogSeeder from '../src/database/seeders/20261017120100-mfa-catalog.js';
import * as leadAttachmentsCatalogSeeder from '../src/database/seeders/20261020100100-lead-attachments-catalog.js';
import * as taskApprovalCatalogSeeder from '../src/database/seeders/20261022110100-task-approval-catalog.js';
import * as hrmsFoundationSeeder from '../src/database/seeders/20261125100100-hrms-foundation-catalog.js';
import * as shiftsCatalogSeeder from '../src/database/seeders/20261125120100-shifts-holidays-catalog.js';
import * as attendanceCatalogSeeder from '../src/database/seeders/20261125140100-attendance-catalog.js';
import * as attendanceDaysCatalogSeeder from '../src/database/seeders/20261125160100-attendance-days-catalog.js';
import * as attendanceImportsCatalogSeeder from '../src/database/seeders/20261125180100-attendance-imports-catalog.js';
import * as attendanceMonthsCatalogSeeder from '../src/database/seeders/20261125200100-attendance-months-catalog.js';
import * as leaveSetupCatalogSeeder from '../src/database/seeders/20261125220100-leave-setup-catalog.js';
import * as leaveRequestsCatalogSeeder from '../src/database/seeders/20261126090100-leave-requests-catalog.js';
import * as biometricCatalogSeeder from '../src/database/seeders/20261126120100-biometric-catalog.js';
import * as salarySetupCatalogSeeder from '../src/database/seeders/20261127090100-salary-setup-catalog.js';
import * as payrollRunsCatalogSeeder from '../src/database/seeders/20261127130100-payroll-runs-catalog.js';
import * as payrollEntriesCatalogSeeder from '../src/database/seeders/20261127150100-payroll-entries-catalog.js';
import * as payrollApprovalCatalogSeeder from '../src/database/seeders/20261127170100-payroll-approval-catalog.js';
import * as payslipsCatalogSeeder from '../src/database/seeders/20261127190100-payslips-catalog.js';
import * as payrollAddonsCatalogSeeder from '../src/database/seeders/20261127210100-payroll-addons-catalog.js';
import * as orgMastersCatalogSeeder from '../src/database/seeders/20261128090100-org-masters-catalog.js';
import * as employeeDocumentsCatalogSeeder from '../src/database/seeders/20261128130100-employee-documents-catalog.js';
import * as groupEntityCatalogSeeder from '../src/database/seeders/20261128150100-group-entity-catalog.js';
import * as requestSetupCatalogSeeder from '../src/database/seeders/20261129090100-request-setup-catalog.js';
import * as hrRequestsCatalogSeeder from '../src/database/seeders/20261129110100-hr-requests-catalog.js';
import * as hrmsNotificationRulesSeeder from '../src/database/seeders/20261129130100-hrms-notification-rules.js';
import * as alertsCatalogSeeder from '../src/database/seeders/20261129150100-alerts-catalog.js';
import * as hrmsRolesCatalogSeeder from '../src/database/seeders/20261129170100-hrms-roles-catalog.js';
import * as employeeHrCatalogSeeder from '../src/database/seeders/20261128110100-employee-hr-catalog.js';
import * as policySettingsSeeder from '../src/database/seeders/20261016190200-reporting-policy-settings.js';
import * as systemSettingsSeeder from '../src/database/seeders/20261015140100-system-settings.js';

export { sentMail };

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'Correct-Horse-Battery-42';

// Tables holding test data. Reference data from the seeders (roles, permissions, settings) is kept.
const DATA_TABLES = [
  'operational_alerts',
  'hr_request_attachments',
  'hr_request_actions',
  'hr_requests',
  'approval_delegations',
  'approval_steps',
  'request_types',
  'entity_financial_years',
  'entity_statutory_profiles',
  'group_profile',
  'employee_documents',
  'employee_employment_records',
  'employee_personal_profiles',
  'document_types',
  'employment_statuses',
  'cost_centers',
  'grades',
  'employee_types',
  'designations',
  'departments',
  'org_locations',
  'final_settlements',
  'bank_payment_exports',
  'payroll_query_attachments',
  'payroll_queries',
  'salary_payments',
  'payslips',
  'employee_penalty_attachments',
  'employee_penalties',
  'payroll_adjustments',
  'employee_loans',
  'payroll_lines',
  'payroll_employees',
  'payroll_runs',
  'payroll_adjustment_types',
  'payroll_penalty_rules',
  'statutory_slabs',
  'statutory_rules',
  'payroll_settings',
  'employee_payroll_profiles',
  'salary_holds',
  'employee_salary_assignments',
  'salary_structure_components',
  'salary_structures',
  'salary_components',
  'biometric_recovery_requests',
  'biometric_raw_punches',
  'biometric_upload_batches',
  'employee_biometric_ids',
  'biometric_device_entities',
  'biometric_devices',
  'biometric_collectors',
  'leave_request_attachments',
  'leave_request_history',
  'leave_request_days',
  'leave_ledger_entries',
  'leave_requests',
  'leave_policies',
  'leave_types',
  'attendance_month_locks',
  'attendance_import_rows',
  'attendance_import_batches',
  'attendance_day_revisions',
  'attendance_punches',
  'attendance_days',
  'attendance_policies',
  'employee_shift_assignments',
  'shift_weekdays',
  'entity_holidays',
  'employee_module_access',
  'employee_entity_assignments',
  'shifts',
  'entities',
  'task_attachments',
  'daily_report_attachments',
  'notification_deliveries',
  'notification_preferences',
  'user_mfa',
  'email_settings',
  'notifications',
  'notification_outbox',
  'job_executions',
  'daily_compliance_days',
  'daily_report_revisions',
  'daily_report_entries',
  'daily_reports',
  'daily_report_exceptions',
  'calendar_holidays',
  'work_calendar_days',
  'work_calendars',
  'task_comments',
  'task_assignment_history',
  'task_status_history',
  'tasks',
  'project_members',
  'projects',
  'auth_sessions',
  'email_verification_tokens',
  'password_reset_tokens',
  'audit_logs',
  'user_roles',
  'users',
  'employees',
];

/** Removes all test data (and captured emails) so every test starts from an empty company. */
export async function resetData() {
  sentMail.length = 0;
  loginThrottle.reset();
  await sequelize.transaction(async (transaction) => {
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0', { transaction });
    for (const table of DATA_TABLES) {
      await sequelize.query(`DELETE FROM ${table}`, { transaction });
    }
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 1', { transaction });
  });
  // Tests may change the permission matrix: put the default grants back (the seeders are idempotent).
  await sequelize.query('DELETE FROM role_permissions');
  await accessCatalogSeeder.up(sequelize.getQueryInterface());
  await projectsCatalogSeeder.up(sequelize.getQueryInterface());
  await tasksCatalogSeeder.up(sequelize.getQueryInterface());
  await commentsCatalogSeeder.up(sequelize.getQueryInterface());
  await dailyReportingCatalogSeeder.up(sequelize.getQueryInterface());
  await oversightCatalogSeeder.up(sequelize.getQueryInterface());
  await freezeCatalogSeeder.up(sequelize.getQueryInterface());
  await reportsCatalogSeeder.up(sequelize.getQueryInterface());
  await mfaCatalogSeeder.up(sequelize.getQueryInterface());
  await leadAttachmentsCatalogSeeder.up(sequelize.getQueryInterface());
  // Tests may change reminder rules: put the defaults back.
  await sequelize.query('DELETE FROM notification_rules');
  await notificationsCatalogSeeder.up(sequelize.getQueryInterface());
  await emailCatalogSeeder.up(sequelize.getQueryInterface());
  await leadAttachmentsCatalogSeeder.up(sequelize.getQueryInterface());
  // Tests may change the reporting policy: put the defaults back.
  await sequelize.query('DELETE FROM system_settings');
  await systemSettingsSeeder.up(sequelize.getQueryInterface());
  await policySettingsSeeder.up(sequelize.getQueryInterface());
  await taskApprovalCatalogSeeder.up(sequelize.getQueryInterface());
  // HRMS permissions and the two seeded entities (OES, OSPL).
  await hrmsFoundationSeeder.up(sequelize.getQueryInterface());
  await shiftsCatalogSeeder.up(sequelize.getQueryInterface());
  await attendanceCatalogSeeder.up(sequelize.getQueryInterface());
  await attendanceDaysCatalogSeeder.up(sequelize.getQueryInterface());
  await attendanceImportsCatalogSeeder.up(sequelize.getQueryInterface());
  await attendanceMonthsCatalogSeeder.up(sequelize.getQueryInterface());
  await leaveSetupCatalogSeeder.up(sequelize.getQueryInterface());
  await leaveRequestsCatalogSeeder.up(sequelize.getQueryInterface());
  await biometricCatalogSeeder.up(sequelize.getQueryInterface());
  await salarySetupCatalogSeeder.up(sequelize.getQueryInterface());
  await payrollRunsCatalogSeeder.up(sequelize.getQueryInterface());
  await payrollEntriesCatalogSeeder.up(sequelize.getQueryInterface());
  await payrollApprovalCatalogSeeder.up(sequelize.getQueryInterface());
  await payslipsCatalogSeeder.up(sequelize.getQueryInterface());
  await payrollAddonsCatalogSeeder.up(sequelize.getQueryInterface());
  await orgMastersCatalogSeeder.up(sequelize.getQueryInterface());
  await employeeHrCatalogSeeder.up(sequelize.getQueryInterface());
  await employeeDocumentsCatalogSeeder.up(sequelize.getQueryInterface());
  await groupEntityCatalogSeeder.up(sequelize.getQueryInterface());
  await requestSetupCatalogSeeder.up(sequelize.getQueryInterface());
  await hrRequestsCatalogSeeder.up(sequelize.getQueryInterface());
  await hrmsNotificationRulesSeeder.up(sequelize.getQueryInterface());
  await alertsCatalogSeeder.up(sequelize.getQueryInterface());
  await hrmsRolesCatalogSeeder.up(sequelize.getQueryInterface());
}

export function buildApp(options = {}) {
  return createApp({ clientOrigin: ORIGIN, checkDatabase: async () => ({ latencyMs: 1 }), ...options });
}

let counter = 0;

/**
 * Creates an employee with a login.
 * @param {{ role?: 'ADMIN'|'MANAGER'|'EMPLOYEE', email?: string, password?: string|null,
 *           userStatus?: string, employeeStatus?: string, managerEmployeeId?: number|null }} [options]
 */
export async function createPerson({
  role = 'EMPLOYEE',
  email,
  password = PASSWORD,
  userStatus = password ? 'ACTIVE' : 'INVITED',
  employeeStatus = 'ACTIVE',
  managerEmployeeId = null,
} = {}) {
  counter += 1;
  const employee = await Employee.create({
    employeeCode: `T-${Date.now()}-${counter}`,
    firstName: 'Test',
    lastName: `Person ${counter}`,
    displayName: `Test Person ${counter}`,
    status: employeeStatus,
    managerEmployeeId,
  });
  const user = await User.create({
    employeeId: employee.id,
    email: email ?? `person${counter}.${Date.now()}@example.com`,
    passwordHash: password ? await hashPassword(password) : null,
    status: userStatus,
  });
  const roleRow = await Role.findOne({ where: { code: role } });
  await UserRole.create({ userId: user.id, roleId: roleRow.id });
  return { employee, user, password };
}

/**
 * Small company for scope tests:
 *   admin (ADMIN, top)
 *   ├─ manager (MANAGER)
 *   │   ├─ report (EMPLOYEE)
 *   │   └─ subManager (MANAGER)
 *   │       └─ indirect (EMPLOYEE)
 *   └─ peerManager (MANAGER)
 *       └─ peerReport (EMPLOYEE)
 */
export async function createCompany() {
  const admin = await createPerson({ role: 'ADMIN' });
  const manager = await createPerson({ role: 'MANAGER', managerEmployeeId: admin.employee.id });
  const report = await createPerson({ managerEmployeeId: manager.employee.id });
  const subManager = await createPerson({ role: 'MANAGER', managerEmployeeId: manager.employee.id });
  const indirect = await createPerson({ managerEmployeeId: subManager.employee.id });
  const peerManager = await createPerson({ role: 'MANAGER', managerEmployeeId: admin.employee.id });
  const peerReport = await createPerson({ managerEmployeeId: peerManager.employee.id });
  return { admin, manager, report, subManager, indirect, peerManager, peerReport };
}

/** Sends a state-changing request with the headers a browser would send. */
export function send(session, method, url) {
  return session.agent[method](url).set('Origin', ORIGIN).set('X-CSRF-Token', session.csrfToken);
}

/** Pulls the token out of the link in the newest captured email. */
export function tokenFromLastEmail() {
  const last = sentMail.at(-1);
  if (!last) throw new Error('No email was sent');
  return last.text.match(/token=([A-Za-z0-9_-]+)/)[1];
}

/** A supertest agent (keeps cookies like a browser) with a CSRF token ready. */
export async function newAgent(app) {
  const agent = request.agent(app);
  const res = await agent.get('/api/v1/auth/csrf');
  return { agent, csrfToken: res.body.data.csrfToken };
}

/** Signs a person in and returns an agent with their session cookie and the fresh CSRF token. */
export async function signIn(app, { user, password = PASSWORD }) {
  const { agent, csrfToken } = await newAgent(app);
  const res = await agent
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrfToken)
    .send({ email: user.email, password });
  if (res.status !== 200) throw new Error(`Sign-in failed in test: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, csrfToken: res.body.data.csrfToken, me: res.body.data };
}
