import { createBrowserRouter } from 'react-router';
import { AppShell } from '../components/layout/AppShell.jsx';
import { RequireAuth, RequirePermission } from '../features/auth/guards.jsx';
import { LoginPage } from '../features/auth/LoginPage.jsx';
import { ActivatePage } from '../features/auth/ActivatePage.jsx';
import { HomePage } from '../features/home/HomePage.jsx';
import { ProfilePage } from '../features/profile/ProfilePage.jsx';
import { ChangePasswordPage } from '../features/profile/ChangePasswordPage.jsx';
import { SessionsPage } from '../features/profile/SessionsPage.jsx';
import { SystemStatusPage } from '../features/system/SystemStatusPage.jsx';
import { NotFoundPage } from '../features/system/NotFoundPage.jsx';

export const router = createBrowserRouter([
  // Signed out
  { path: '/login', element: <LoginPage /> },
  { path: '/activate', element: <ActivatePage /> },

  // Signed in
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'me/profile', element: <ProfilePage /> },
          { path: 'me/password', element: <ChangePasswordPage /> },
          {
            element: <RequirePermission permission="sessions.view_own" />,
            children: [{ path: 'me/sessions', element: <SessionsPage /> }],
          },
          {
            element: <RequirePermission permission="system.view_status" />,
            children: [{ path: 'system/status', element: <SystemStatusPage /> }],
          },
        ],
      },
    ],
  },

  { path: '*', element: <NotFoundPage /> },
]);
