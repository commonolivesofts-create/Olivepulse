import { RouterProvider } from 'react-router';
import { LucideProvider } from 'lucide-react';
import { AuthProvider } from '../features/auth/AuthProvider.jsx';
import { ICON_DEFAULTS } from '../components/ui/iconSizes.js';
import { router } from './router.jsx';

export function App() {
  return (
    // Same stroke width and default size for every icon in the app.
    <LucideProvider size={ICON_DEFAULTS.size} strokeWidth={ICON_DEFAULTS.strokeWidth}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </LucideProvider>
  );
}
