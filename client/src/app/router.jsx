import { createBrowserRouter } from 'react-router';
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
          guarded('projects.view', [
            { path: 'projects', element: <ProjectListPage /> },
            { path: 'projects/:id', element: <ProjectDetailPage /> },
            guarded('tasks.view', [{ path: 'projects/:id/tasks', element: <ProjectTasksPage /> }]),
          ]),
          guarded('projects.create', [{ path: 'projects/new', element: <NewProjectPage /> }]),
          guarded('projects.update', [{ path: 'projects/:id/edit', element: <EditProjectPage /> }]),
          guarded('access.view', [{ path: 'admin/permissions', element: <PermissionMatrixPage /> }]),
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
