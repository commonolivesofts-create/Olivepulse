import { Navigate, createBrowserRouter } from 'react-router';
import { lazyPage } from './lazyPage.js';
import { AppShell } from '../components/layout/AppShell.jsx';
import { ChooseAppPage } from '../components/layout/ChooseAppPage.jsx';
import { RequireAuth, RequirePermission } from '../features/auth/guards.jsx';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { ActivatePage } from '../features/auth/ActivatePage.jsx';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage.jsx';
import { HomePage } from '../features/home/HomePage.jsx';
import { NotFoundPage } from '../features/system/NotFoundPage.jsx';

// Every other page is downloaded the first time it is opened (code splitting, D-87).
const EmployeeListPage = lazyPage(() => import('../features/employees/EmployeeListPage.jsx'), 'EmployeeListPage');
const EditEmployeePage = lazyPage(() => import('../features/employees/EmployeeFormPage.jsx'), 'EditEmployeePage');
const NewEmployeePage = lazyPage(() => import('../features/employees/EmployeeFormPage.jsx'), 'NewEmployeePage');
const EmployeeDetailPage = lazyPage(() => import('../features/employees/EmployeeDetailPage.jsx'), 'EmployeeDetailPage');
const ReportingTreePage = lazyPage(() => import('../features/employees/ReportingTreePage.jsx'), 'ReportingTreePage');
const ProfilePage = lazyPage(() => import('../features/profile/ProfilePage.jsx'), 'ProfilePage');
const ChangePasswordPage = lazyPage(() => import('../features/profile/ChangePasswordPage.jsx'), 'ChangePasswordPage');
const SessionsPage = lazyPage(() => import('../features/profile/SessionsPage.jsx'), 'SessionsPage');
const TwoStepPage = lazyPage(() => import('../features/profile/TwoStepPage.jsx'), 'TwoStepPage');
const SystemStatusPage = lazyPage(() => import('../features/system/SystemStatusPage.jsx'), 'SystemStatusPage');
const StyleGuidePage = lazyPage(() => import('../features/styleGuide/StyleGuidePage.jsx'), 'StyleGuidePage');
const PermissionMatrixPage = lazyPage(
  () => import('../features/access/PermissionMatrixPage.jsx'),
  'PermissionMatrixPage',
);
const ProjectListPage = lazyPage(() => import('../features/projects/ProjectListPage.jsx'), 'ProjectListPage');
const ProjectDetailPage = lazyPage(() => import('../features/projects/ProjectDetailPage.jsx'), 'ProjectDetailPage');
const NewSubProjectPage = lazyPage(() => import('../features/projects/SubProjectFormPage.jsx'), 'NewSubProjectPage');
const EditProjectPage = lazyPage(() => import('../features/projects/ProjectFormPage.jsx'), 'EditProjectPage');
const NewProjectPage = lazyPage(() => import('../features/projects/ProjectFormPage.jsx'), 'NewProjectPage');
const TaskListPage = lazyPage(() => import('../features/tasks/TaskListPage.jsx'), 'TaskListPage');
const TaskApprovalsPage = lazyPage(() => import('../features/tasks/TaskApprovalsPage.jsx'), 'TaskApprovalsPage');
const TaskDetailPage = lazyPage(() => import('../features/tasks/TaskDetailPage.jsx'), 'TaskDetailPage');
const EditTaskPage = lazyPage(() => import('../features/tasks/TaskFormPage.jsx'), 'EditTaskPage');
const NewTaskPage = lazyPage(() => import('../features/tasks/TaskFormPage.jsx'), 'NewTaskPage');
const TasksIndexPage = lazyPage(() => import('../features/tasks/TasksIndexPage.jsx'), 'TasksIndexPage');
const TaskBoardPage = lazyPage(() => import('../features/tasks/TaskBoardPage.jsx'), 'TaskBoardPage');
const ProjectTasksPage = lazyPage(() => import('../features/projects/ProjectTasksPage.jsx'), 'ProjectTasksPage');
const DailyReportPage = lazyPage(() => import('../features/dailyReports/DailyReportPage.jsx'), 'DailyReportPage');
const DailyHistoryPage = lazyPage(() => import('../features/dailyReports/DailyHistoryPage.jsx'), 'DailyHistoryPage');
const ReportDetailPage = lazyPage(() => import('../features/dailyReports/ReportDetailPage.jsx'), 'ReportDetailPage');
const ExceptionsPage = lazyPage(() => import('../features/dailyReports/ExceptionsPage.jsx'), 'ExceptionsPage');
const TeamDayPage = lazyPage(() => import('../features/dailyReports/TeamMonitorPage.jsx'), 'TeamDayPage');
const TeamPeriodPage = lazyPage(() => import('../features/dailyReports/TeamMonitorPage.jsx'), 'TeamPeriodPage');
const PersonDaysPage = lazyPage(() => import('../features/dailyReports/PersonDaysPage.jsx'), 'PersonDaysPage');
const CorrectReportPage = lazyPage(() => import('../features/dailyReports/CorrectReportPage.jsx'), 'CorrectReportPage');
const SettingsPage = lazyPage(() => import('../features/settings/SettingsPage.jsx'), 'SettingsPage');
const NotificationsPage = lazyPage(
  () => import('../features/notifications/NotificationsPage.jsx'),
  'NotificationsPage',
);
const NotificationRulesPage = lazyPage(
  () => import('../features/notifications/NotificationRulesPage.jsx'),
  'NotificationRulesPage',
);
const EmailSettingsPage = lazyPage(
  () => import('../features/notifications/EmailSettingsPage.jsx'),
  'EmailSettingsPage',
);
const DeliveryLogPage = lazyPage(() => import('../features/notifications/DeliveryLogPage.jsx'), 'DeliveryLogPage');
const EmailChoicesPage = lazyPage(() => import('../features/notifications/EmailChoicesPage.jsx'), 'EmailChoicesPage');
const WorkCalendarPage = lazyPage(() => import('../features/settings/WorkCalendarPage.jsx'), 'WorkCalendarPage');
const FinishedDaysPage = lazyPage(() => import('../features/settings/FinishedDaysPage.jsx'), 'FinishedDaysPage');
const DailyRegisterPage = lazyPage(() => import('../features/reports/DailyRegisterPage.jsx'), 'DailyRegisterPage');
const RegisterDaysPage = lazyPage(() => import('../features/reports/DailyRegisterPage.jsx'), 'RegisterDaysPage');
const PersonBlockersPage = lazyPage(() => import('../features/reports/WorkSummaryPage.jsx'), 'PersonBlockersPage');
const PersonTasksPage = lazyPage(() => import('../features/reports/WorkSummaryPage.jsx'), 'PersonTasksPage');
const WorkSummaryPage = lazyPage(() => import('../features/reports/WorkSummaryPage.jsx'), 'WorkSummaryPage');
const ActivityReportPage = lazyPage(() => import('../features/reports/WorkReportPages.jsx'), 'ActivityReportPage');
const ProjectProgressPage = lazyPage(() => import('../features/reports/WorkReportPages.jsx'), 'ProjectProgressPage');
const TaskPerformancePage = lazyPage(() => import('../features/reports/WorkReportPages.jsx'), 'TaskPerformancePage');
const TeamCapacityPage = lazyPage(() => import('../features/reports/WorkReportPages.jsx'), 'TeamCapacityPage');
const HrmsHomePage = lazyPage(() => import('../features/hrms/HrmsHomePage.jsx'), 'HrmsHomePage');
const EntityListPage = lazyPage(() => import('../features/hrms/EntityListPage.jsx'), 'EntityListPage');
const NewEntityPage = lazyPage(() => import('../features/hrms/EntityFormPage.jsx'), 'NewEntityPage');
const EditEntityPage = lazyPage(() => import('../features/hrms/EntityFormPage.jsx'), 'EditEntityPage');
const ShiftListPage = lazyPage(() => import('../features/hrms/ShiftListPage.jsx'), 'ShiftListPage');
const NewShiftPage = lazyPage(() => import('../features/hrms/ShiftFormPage.jsx'), 'NewShiftPage');
const EditShiftPage = lazyPage(() => import('../features/hrms/ShiftFormPage.jsx'), 'EditShiftPage');
const ShiftAssignmentsPage = lazyPage(
  () => import('../features/hrms/ShiftAssignmentsPage.jsx'),
  'ShiftAssignmentsPage',
);
const HolidaysPage = lazyPage(() => import('../features/hrms/HolidaysPage.jsx'), 'HolidaysPage');
const SchedulePage = lazyPage(() => import('../features/hrms/SchedulePage.jsx'), 'SchedulePage');
const PolicyListPage = lazyPage(() => import('../features/hrms/PolicyListPage.jsx'), 'PolicyListPage');
const NewPolicyPage = lazyPage(() => import('../features/hrms/PolicyFormPage.jsx'), 'NewPolicyPage');
const EditPolicyPage = lazyPage(() => import('../features/hrms/PolicyFormPage.jsx'), 'EditPolicyPage');
const AttendanceRegisterPage = lazyPage(
  () => import('../features/hrms/AttendanceRegisterPage.jsx'),
  'AttendanceRegisterPage',
);
const AttendanceDayPage = lazyPage(() => import('../features/hrms/AttendanceDayPage.jsx'), 'AttendanceDayPage');
const AttendanceMonthPage = lazyPage(() => import('../features/hrms/AttendanceMonthPage.jsx'), 'AttendanceMonthPage');
const MyAttendancePage = lazyPage(() => import('../features/hrms/MyAttendancePage.jsx'), 'MyAttendancePage');
const MyReportsPage = lazyPage(() => import('../features/reports/MyReportsPage.jsx'), 'MyReportsPage');
const AttendanceImportPage = lazyPage(
  () => import('../features/hrms/AttendanceImportPage.jsx'),
  'AttendanceImportPage',
);
const AttendanceImportDetailPage = lazyPage(
  () => import('../features/hrms/AttendanceImportDetailPage.jsx'),
  'AttendanceImportDetailPage',
);
const MonthApprovalPage = lazyPage(() => import('../features/hrms/MonthApprovalPage.jsx'), 'MonthApprovalPage');
const ProcessingPage = lazyPage(() => import('../features/hrms/ProcessingPage.jsx'), 'ProcessingPage');
const AttendanceReportsPage = lazyPage(
  () => import('../features/hrms/AttendanceReportsPage.jsx'),
  'AttendanceReportsPage',
);
const LeaveSetupPage = lazyPage(() => import('../features/leave/LeaveSetupPage.jsx'), 'LeaveSetupPage');
const LeaveBalancesPage = lazyPage(() => import('../features/leave/LeaveBalancesPage.jsx'), 'LeaveBalancesPage');
const AnnualLeavePage = lazyPage(() => import('../features/leave/AnnualLeavePage.jsx'), 'AnnualLeavePage');
const PersonLeavePage = lazyPage(() => import('../features/leave/PersonLeavePage.jsx'), 'PersonLeavePage');
const MyLeavePage = lazyPage(() => import('../features/leave/PersonLeavePage.jsx'), 'MyLeavePage');
const ApplyLeavePage = lazyPage(() => import('../features/leave/ApplyLeavePage.jsx'), 'ApplyLeavePage');
const LeaveRequestPage = lazyPage(() => import('../features/leave/LeaveRequestPage.jsx'), 'LeaveRequestPage');
const LeaveApprovalsPage = lazyPage(() => import('../features/leave/LeaveApprovalsPage.jsx'), 'LeaveApprovalsPage');
const LeaveCalendarPage = lazyPage(() => import('../features/leave/LeaveCalendarPage.jsx'), 'LeaveCalendarPage');
const LeaveReportsPage = lazyPage(() => import('../features/leave/LeaveReportsPage.jsx'), 'LeaveReportsPage');
const PayrollSetupPage = lazyPage(() => import('../features/payroll/PayrollSetupPage.jsx'), 'PayrollSetupPage');
const PayrollRulesPage = lazyPage(() => import('../features/payroll/PayrollRulesPage.jsx'), 'PayrollRulesPage');
const PayrollRunsPage = lazyPage(() => import('../features/payroll/PayrollRunsPage.jsx'), 'PayrollRunsPage');
const PayrollRunPage = lazyPage(() => import('../features/payroll/PayrollRunPage.jsx'), 'PayrollRunPage');
const PayrollPersonPage = lazyPage(() => import('../features/payroll/PayrollPersonPage.jsx'), 'PayrollPersonPage');
const PayrollEntriesPage = lazyPage(() => import('../features/payroll/PayrollEntriesPage.jsx'), 'PayrollEntriesPage');
const MyPayrollPage = lazyPage(() => import('../features/payroll/MyPayrollPage.jsx'), 'MyPayrollPage');
const MyPayrollMonthPage = lazyPage(() => import('../features/payroll/MyPayrollPage.jsx'), 'MyPayrollMonthPage');
const PayrollQueriesPage = lazyPage(() => import('../features/payroll/PayrollQueriesPage.jsx'), 'PayrollQueriesPage');
const SettlementsPage = lazyPage(() => import('../features/payroll/SettlementsPage.jsx'), 'SettlementsPage');
const MyRequestsPage = lazyPage(() => import('../features/requests/MyRequestsPage.jsx'), 'MyRequestsPage');
const HrRequestPage = lazyPage(() => import('../features/requests/HrRequestPage.jsx'), 'HrRequestPage');
const MyApprovalsPage = lazyPage(() => import('../features/requests/MyApprovalsPage.jsx'), 'MyApprovalsPage');
const ReportCentrePage = lazyPage(() => import('../features/reports/ReportCentrePage.jsx'), 'ReportCentrePage');
const HrmsSummaryReportsPage = lazyPage(
  () => import('../features/reports/HrmsSummaryReportsPage.jsx'),
  'HrmsSummaryReportsPage',
);
const PeopleReportPage = lazyPage(() => import('../features/org/PeopleReportPage.jsx'), 'PeopleReportPage');
const AlertsPage = lazyPage(() => import('../features/alerts/AlertsPage.jsx'), 'AlertsPage');
const RequestRegisterPage = lazyPage(
  () => import('../features/requests/RequestRegisterPage.jsx'),
  'RequestRegisterPage',
);
const RequestSetupPage = lazyPage(() => import('../features/requests/RequestSetupPage.jsx'), 'RequestSetupPage');
const GroupPage = lazyPage(() => import('../features/org/GroupPage.jsx'), 'GroupPage');
const ImportPage = lazyPage(() => import('../features/org/ImportPage.jsx'), 'ImportPage');
const ExpiringDocumentsPage = lazyPage(
  () => import('../features/org/ExpiringDocumentsPage.jsx'),
  'ExpiringDocumentsPage',
);
const OrganisationPage = lazyPage(() => import('../features/org/OrganisationPage.jsx'), 'OrganisationPage');
const SalariesPage = lazyPage(() => import('../features/payroll/SalariesPage.jsx'), 'SalariesPage');
const EmployeeSalaryPage = lazyPage(() => import('../features/payroll/EmployeeSalaryPage.jsx'), 'EmployeeSalaryPage');
const BiometricPage = lazyPage(() => import('../features/biometric/BiometricPage.jsx'), 'BiometricPage');
const BiometricHealthPage = lazyPage(
  () => import('../features/biometric/BiometricHealthPage.jsx'),
  'BiometricHealthPage',
);
const AuditLogPage = lazyPage(() => import('../features/audit/AuditLogPage.jsx'), 'AuditLogPage');
const SessionsAdminPage = lazyPage(() => import('../features/admin/SessionsAdminPage.jsx'), 'SessionsAdminPage');

/** Routes that need a permission. The API checks the same permission on every request. */
const guarded = (permission, children) => ({ element: <RequirePermission permission={permission} />, children });

export const router = createBrowserRouter([
  // Signed out
  { path: '/login', element: <LoginPage /> },
  { path: '/activate', element: <ActivatePage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },

  // Signed in
  {
    element: <RequireAuth />,
    children: [
      // Right after sign-in for people with both apps (Stage 17B): full screen, outside the app frame.
      { path: 'choose-app', element: <ChooseAppPage /> },
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },

          guarded('employees.view', [
            { path: 'employees', element: <EmployeeListPage /> },
            { path: 'employees/:id', element: <EmployeeDetailPage /> },
          ]),
          guarded('employees.create', [{ path: 'employees/new', element: <NewEmployeePage /> }]),
          guarded('employees.update', [{ path: 'employees/:id/edit', element: <EditEmployeePage /> }]),
          guarded('employees.view_tree', [{ path: 'employees/tree', element: <ReportingTreePage /> }]),

          { path: 'me/profile', element: <ProfilePage /> },
          { path: 'me/password', element: <ChangePasswordPage /> },
          { path: 'me/two-step', element: <TwoStepPage /> },
          guarded('sessions.view_own', [{ path: 'me/sessions', element: <SessionsPage /> }]),
          guarded('tasks.view', [
            { path: 'tasks', element: <TasksIndexPage /> },
            { path: 'tasks/mine', element: <TaskListPage key="mine" view="mine" /> },
            { path: 'tasks/team', element: <TaskListPage key="team" view="team" /> },
            { path: 'tasks/approvals', element: <TaskApprovalsPage /> },
            { path: 'tasks/board', element: <TaskBoardPage /> },
            { path: 'tasks/:id', element: <TaskDetailPage /> },
          ]),
          guarded('tasks.create', [{ path: 'tasks/new', element: <NewTaskPage /> }]),
          guarded('tasks.update', [{ path: 'tasks/:id/edit', element: <EditTaskPage /> }]),
          guarded('daily_reports.submit_own', [
            { path: 'daily-updates', element: <Navigate to="/daily-updates/today" replace /> },
            { path: 'daily-updates/today', element: <DailyReportPage /> },
            { path: 'daily-updates/day/:date', element: <DailyReportPage /> },
            { path: 'daily-updates/history', element: <DailyHistoryPage /> },
            { path: 'daily-updates/:id', element: <ReportDetailPage /> },
          ]),
          guarded('daily_reports.view_compliance', [
            { path: 'daily-updates/team', element: <TeamDayPage /> },
            { path: 'daily-updates/team/period', element: <TeamPeriodPage /> },
            { path: 'daily-updates/people/:employeeId', element: <PersonDaysPage /> },
          ]),
          guarded('daily_reports.correct', [{ path: 'daily-updates/:id/correct', element: <CorrectReportPage /> }]),
          guarded('daily_reports.manage_exceptions', [
            { path: 'daily-updates/exceptions', element: <ExceptionsPage /> },
          ]),
          guarded('projects.view', [
            { path: 'projects', element: <ProjectListPage /> },
            { path: 'projects/:id', element: <ProjectDetailPage /> },
            // Leads add sub-projects without projects.create (D-98); the page says when they cannot.
            { path: 'projects/:id/sub-projects/new', element: <NewSubProjectPage /> },
            guarded('tasks.view', [{ path: 'projects/:id/tasks', element: <ProjectTasksPage /> }]),
          ]),
          guarded('projects.create', [{ path: 'projects/new', element: <NewProjectPage /> }]),
          guarded('projects.update', [{ path: 'projects/:id/edit', element: <EditProjectPage /> }]),
          // HRMS (Stage 7A)
          guarded('hrms.view', [{ path: 'hrms', element: <HrmsHomePage /> }]),
          guarded('entities.view', [{ path: 'hrms/entities', element: <EntityListPage /> }]),
          guarded('entities.manage', [
            { path: 'hrms/entities/new', element: <NewEntityPage /> },
            { path: 'hrms/entities/:id/edit', element: <EditEntityPage /> },
          ]),
          // Shifts and holidays (Stage 7B)
          guarded('shifts.view', [{ path: 'hrms/shifts', element: <ShiftListPage /> }]),
          guarded('shifts.manage', [
            { path: 'hrms/shifts/new', element: <NewShiftPage /> },
            { path: 'hrms/shifts/:id/edit', element: <EditShiftPage /> },
          ]),
          guarded('shift_assignments.view', [{ path: 'hrms/shift-assignments', element: <ShiftAssignmentsPage /> }]),
          guarded('holidays.manage', [{ path: 'hrms/holidays', element: <HolidaysPage /> }]),
          guarded('work_schedule.view_own', [{ path: 'hrms/calendar', element: <SchedulePage /> }]),
          // Attendance policies (Stage 7C)
          guarded('attendance_policies.view', [{ path: 'hrms/attendance-policies', element: <PolicyListPage /> }]),
          guarded('attendance_policies.manage', [
            { path: 'hrms/attendance-policies/new', element: <NewPolicyPage /> },
            { path: 'hrms/attendance-policies/:id/edit', element: <EditPolicyPage /> },
          ]),
          // Attendance days (Stage 7D)
          guarded('attendance.view_own', [
            { path: 'hrms/my-attendance', element: <MyAttendancePage /> },
            { path: 'hrms/my-reports', element: <MyReportsPage /> },
            { path: 'hrms/my-reports/:tab', element: <MyReportsPage /> },
            // Own day for everyone; others' days need attendance.view_team (the API checks the scope).
            { path: 'hrms/attendance/day', element: <AttendanceDayPage /> },
          ]),
          guarded('attendance.view_team', [
            { path: 'hrms/attendance', element: <AttendanceRegisterPage /> },
            { path: 'hrms/attendance/month', element: <AttendanceMonthPage /> },
          ]),
          // Excel attendance import (Stage 7E)
          guarded('attendance_imports.manage', [
            { path: 'hrms/attendance-import', element: <AttendanceImportPage /> },
            { path: 'hrms/attendance-import/:id', element: <AttendanceImportDetailPage /> },
          ]),
          // Month approval, processing, reports (Stage 7F)
          guarded('attendance_months.approve', [{ path: 'hrms/attendance/approval', element: <MonthApprovalPage /> }]),
          guarded('attendance.recalculate', [{ path: 'hrms/attendance/processing', element: <ProcessingPage /> }]),
          guarded('attendance_reports.view', [{ path: 'hrms/attendance/reports', element: <AttendanceReportsPage /> }]),
          // Leave (Stage 8A)
          guarded('leave_setup.view', [{ path: 'hrms/leave/setup', element: <LeaveSetupPage /> }]),
          guarded('leave_balances.view_own', [{ path: 'hrms/my-leave', element: <MyLeavePage /> }]),
          guarded('leave_balances.view_team', [
            { path: 'hrms/leave/balances', element: <LeaveBalancesPage /> },
            { path: 'hrms/leave/balances/:employeeId', element: <PersonLeavePage /> },
          ]),
          guarded('leave_balances.adjust', [{ path: 'hrms/leave/annual', element: <AnnualLeavePage /> }]),
          // Leave requests (Stage 8C); the API decides who may see each request.
          guarded('leave_requests.apply', [{ path: 'hrms/leave/apply', element: <ApplyLeavePage /> }]),
          { path: 'hrms/leave/requests/:id', element: <LeaveRequestPage /> },
          { path: 'hrms/leave/approvals', element: <LeaveApprovalsPage /> },
          // Leave calendar and reports (Stage 8E); the API checks the permissions.
          { path: 'hrms/leave/calendar', element: <LeaveCalendarPage /> },
          { path: 'hrms/leave/reports', element: <LeaveReportsPage /> },
          // Payroll (Stage 10A)
          guarded('payroll_setup.view', [
            { path: 'hrms/payroll/setup', element: <PayrollSetupPage /> },
            { path: 'hrms/payroll/rules', element: <PayrollRulesPage /> },
          ]),
          guarded('payroll_runs.view', [
            { path: 'hrms/payroll/runs', element: <PayrollRunsPage /> },
            { path: 'hrms/payroll/runs/:id', element: <PayrollRunPage /> },
            { path: 'hrms/payroll/runs/:id/employees/:employeeId', element: <PayrollPersonPage /> },
          ]),
          guarded('payroll_entries.view', [{ path: 'hrms/payroll/entries', element: <PayrollEntriesPage /> }]),
          guarded('payslips.view_own', [
            { path: 'hrms/my-payroll', element: <MyPayrollPage /> },
            { path: 'hrms/my-payroll/:id', element: <MyPayrollMonthPage /> },
          ]),
          guarded('payroll_queries.respond', [{ path: 'hrms/payroll/queries', element: <PayrollQueriesPage /> }]),
          guarded('final_settlements.view', [{ path: 'hrms/payroll/settlements', element: <SettlementsPage /> }]),
          // Organisation masters (Stage 11A)
          guarded('org_masters.view', [
            { path: 'hrms/organisation', element: <Navigate to="/hrms/organisation/locations" replace /> },
            { path: 'hrms/organisation/:kind', element: <OrganisationPage /> },
            { path: 'hrms/expiring-documents', element: <ExpiringDocumentsPage /> },
            { path: 'hrms/group', element: <GroupPage /> },
            { path: 'hrms/requests', element: <MyRequestsPage /> },
            { path: 'hrms/requests/:id', element: <HrRequestPage /> },
            { path: 'hrms/approvals', element: <MyApprovalsPage /> },
            { path: 'hrms/request-register', element: <RequestRegisterPage /> },
            { path: 'hrms/alerts', element: <AlertsPage /> },
            { path: 'hrms/people-report', element: <PeopleReportPage /> },
            { path: 'hrms/reports', element: <ReportCentrePage /> },
            { path: 'hrms/summary-reports', element: <HrmsSummaryReportsPage /> },
            { path: 'hrms/summary-reports/:tab', element: <HrmsSummaryReportsPage /> },
            { path: 'hrms/request-setup', element: <RequestSetupPage /> },
            { path: 'hrms/request-setup/:tab', element: <RequestSetupPage /> },
            { path: 'hrms/import', element: <ImportPage /> },
          ]),
          guarded('salaries.view', [
            { path: 'hrms/payroll/salaries', element: <SalariesPage /> },
            { path: 'hrms/payroll/salaries/:employeeId', element: <EmployeeSalaryPage /> },
          ]),
          // Biometric (Stage 9A)
          guarded('biometric.view', [
            { path: 'hrms/biometric', element: <BiometricPage /> },
            { path: 'hrms/biometric/health', element: <BiometricHealthPage /> },
          ]),
          guarded('access.view', [{ path: 'admin/permissions', element: <PermissionMatrixPage /> }]),
          guarded('settings.view', [{ path: 'admin/settings', element: <SettingsPage /> }]),
          guarded('notifications.view_own', [
            { path: 'notifications', element: <NotificationsPage /> },
            { path: 'me/notifications', element: <EmailChoicesPage /> },
          ]),
          guarded('email_settings.configure', [{ path: 'admin/email', element: <EmailSettingsPage /> }]),
          guarded('notifications.view_deliveries', [
            { path: 'admin/notifications/deliveries', element: <DeliveryLogPage /> },
          ]),
          guarded('notifications.configure_rules', [
            { path: 'admin/notifications/rules', element: <NotificationRulesPage /> },
          ]),
          guarded('work_calendar.configure', [{ path: 'admin/work-calendar', element: <WorkCalendarPage /> }]),
          guarded('daily_reports.recalculate', [{ path: 'admin/finished-days', element: <FinishedDaysPage /> }]),
          guarded('reports.view', [
            { path: 'reports', element: <Navigate to="/reports/daily-compliance" replace /> },
            { path: 'reports/daily-compliance', element: <DailyRegisterPage /> },
            { path: 'reports/daily-compliance/days', element: <RegisterDaysPage /> },
            { path: 'reports/employees', element: <WorkSummaryPage /> },
            { path: 'reports/employees/:employeeId/tasks', element: <PersonTasksPage /> },
            { path: 'reports/employees/:employeeId/blockers', element: <PersonBlockersPage /> },
            { path: 'reports/tasks', element: <TaskPerformancePage /> },
            { path: 'reports/projects', element: <ProjectProgressPage /> },
            { path: 'reports/team-capacity', element: <TeamCapacityPage /> },
            guarded('audit.view', [{ path: 'reports/activity', element: <ActivityReportPage /> }]),
          ]),
          guarded('audit.view', [{ path: 'admin/audit', element: <AuditLogPage /> }]),
          guarded('sessions.manage', [{ path: 'admin/sessions', element: <SessionsAdminPage /> }]),
          guarded('system.view_status', [
            { path: 'system/status', element: <SystemStatusPage /> },
            // Admin-only style guide: the reference for future screens.
            { path: 'style-guide', element: <StyleGuidePage /> },
          ]),
        ],
      },
    ],
  },

  { path: '*', element: <NotFoundPage /> },
]);
