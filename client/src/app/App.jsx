import { RouterProvider } from 'react-router';
import { AuthProvider } from '../features/auth/AuthProvider.jsx';
import { router } from './router.jsx';

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
