import { Navigate } from 'react-router';
import { useAuth } from '../auth/authContext.js';
import { TaskListPage } from './TaskListPage.jsx';

/** /tasks: "All tasks" for Admins and Managers (sitemap); Employees only have their own list. */
export function TasksIndexPage() {
  const { me } = useAuth();
  if (me.role.dataScope === 'SELF') return <Navigate to="/tasks/mine" replace />;
  return <TaskListPage key="all" view="all" />;
}
