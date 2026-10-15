import { createContext, useContext } from 'react';

/**
 * @typedef {{
 *   status: 'loading' | 'authenticated' | 'anonymous' | 'error',
 *   me: null | { user: object, employee: object, role: { code: string, name: string }, permissions: string[], session: object },
 *   sessionExpired: boolean,
 *   error: Error | null,
 *   login: (email: string, password: string) => Promise<void>,
 *   logout: () => Promise<void>,
 *   refresh: () => Promise<void>,
 *   hasPermission: (key: string) => boolean,
 * }} AuthValue
 */

/** @type {import('react').Context<AuthValue | null>} */
export const AuthContext = createContext(null);

/** The signed-in user and sign-in actions. Must be used inside <AuthProvider>. */
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>.');
  return value;
}
