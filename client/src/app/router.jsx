import { Navigate, createBrowserRouter } from 'react-router';
import { AppShell } from '../components/layout/AppShell.jsx';
import { RequireAuth, RequirePermission } from '../features/auth/guards.jsx';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { ActivatePage } from '../features/auth/ActivatePage.jsx';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage.jsx';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage.jsx';
import { HomePage } from '../features/home/HomePage.jsx';
import { EmployeeListPage } from '../features/employees/EmployeeListPage.jsx';
import { EditEmployeePage, NewEmployeePage } from '../features/employees/EmployeeFormPage.jsx';
import { EmployeeDetailPage } from '../features/employees/EmployeeDetailPage.jsx';
import { ReportingTreePage } from '../features/employees/ReportingTreePage.jsx';
import { ProfilePage } from '../features/profile/ProfilePage.jsx';
import { ChangePasswordPage } from '../features/profile/ChangePasswordPage.jsx';
import { SessionsPage } from '../features/profile/SessionsPage.jsx';
import { SystemStatusPage } from '../features/system/SystemStatusPage.jsx';
import { NotFoundPage } from '../features/system/NotFoundPage.jsx';
import { StyleGuidePage } from '../features/styleGuide/StyleGuidePage.jsx';
import { PermissionMatrixPage } from '../features/access/PermissionMatrixPage.jsx';
import { ProjectListPage } from '../features/projects/ProjectListPage.jsx';
import { ProjectDetailPage } from '../features/projects/ProjectDetailPage.jsx';
import { EditProjectPage, NewProjectPage } from '../features/projects/ProjectFormPage.jsx';
import { TaskListPage } from '../features/tasks/TaskListPage.jsx';
import { TaskDetailPage } from '../features/tasks/TaskDetailPage.jsx';
import { EditTaskPage, NewTaskPage } from '../features/tasks/TaskFormPage.jsx';
import { TasksIndexPage } from '../features/tasks/TasksIndexPage.jsx';
import { TaskBoardPage } from '../features/tasks/TaskBoardPage.jsx';
import { ProjectTasksPage } from '../features/projects/ProjectTasksPage.jsx';
import { DailyReportPage } from '../features/dailyReports/DailyReportPage.jsx';
import { DailyHistoryPage } from '../features/dailyReports/DailyHistoryPage.jsx';
import { ReportDetailPage } from '../features/dailyReports/ReportDetailPage.jsx';
import { ExceptionsPage } from '../features/dailyReports/ExceptionsPage.jsx';
import { TeamDayPage, TeamPeriodPage } from '../features/dailyReports/TeamMonitorPage.jsx';
import { PersonDaysPage } from '../features/dailyReports/PersonDaysPage.jsx';
import { CorrectReportPage } from '../features/dailyReports/CorrectReportPage.jsx';
import { SettingsPage } from '../features/settings/SettingsPage.jsx';
import { NotificationsPage } from '../features/notifications/NotificationsPage.jsx';
import { NotificationRulesPage } from '../features/notifications/NotificationRulesPage.jsx';
import { EmailSettingsPage } from '../features/notifications/EmailSettingsPage.jsx';
import { DeliveryLogPage } from '../features/notifications/DeliveryLogPage.jsx';
import { EmailChoicesPage } from '../features/notifications/EmailChoicesPage.jsx';
import { WorkCalendarPage } from '../features/settings/WorkCalendarPage.jsx';
import { FinishedDaysPage } from '../features/settings/FinishedDaysPage.jsx';
import { DailyRegisterPage, RegisterDaysPage } from '../features/reports/DailyRegisterPage.jsx';
import { PersonBlockersPage, PersonTasksPage, WorkSummaryPage } from '../features/reports/WorkSummaryPage.jsx';
import {
  ActivityReportPage,
  ProjectProgressPage,
  TaskPerformancePage,
  TeamCapacityPage,
} from '../features/reports/WorkReportPages.jsx';
import { AuditLogPage } from '../features/audit/AuditLogPage.jsx';
import { SessionsAdminPage } from '../features/admin/SessionsAdminPage.jsx';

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
          guarded('sessions.view_own', [{ path: 'me/sessions', element: <SessionsPage /> }]),
          guarded('tasks.view', [
            { path: 'tasks', element: <TasksIndexPage /> },
            { path: 'tasks/mine', element: <TaskListPage key="mine" view="mine" /> },
            { path: 'tasks/team', element: <TaskListPage key="team" view="team" /> },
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
            guarded('tasks.view', [{ path: 'projects/:id/tasks', element: <ProjectTasksPage /> }]),
          ]),
          guarded('projects.create', [{ path: 'projects/new', element: <NewProjectPage /> }]),
          guarded('projects.update', [{ path: 'projects/:id/edit', element: <EditProjectPage /> }]),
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
