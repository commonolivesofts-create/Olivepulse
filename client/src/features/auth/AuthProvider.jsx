import { useCallback, useEffect, useMemo, useState } from 'react';
import { UNAUTHORIZED_EVENT } from '../../services/apiClient.js';
import { AuthContext } from './authContext.js';
import * as authApi from './authApi.js';
import { clearReauthToken } from './reauthStore.js';

const INITIAL = { status: 'loading', me: null, sessionExpired: false, error: null };

/** Loads the current user once (GET /auth/me) and shares it with the whole app. */
export function AuthProvider({ children }) {
  const [state, setState] = useState(INITIAL);

  const applyMe = useCallback((promise) => {
    return promise.then(
      ({ data }) => setState({ status: 'authenticated', me: data, sessionExpired: false, error: null }),
      (error) =>
        setState({
          status: error.status === 401 ? 'anonymous' : 'error',
          me: null,
          sessionExpired: false,
          error: error.status === 401 ? null : error,
        }),
    );
  }, []);

  useEffect(() => {
    applyMe(authApi.fetchMe());
  }, [applyMe]);

  // Any 401 from the API while signed in means the session ended (timeout, signed out elsewhere).
  useEffect(() => {
    const onUnauthorized = () =>
      setState((prev) =>
        prev.status === 'authenticated' ? { status: 'anonymous', me: null, sessionExpired: true, error: null } : prev,
      );
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  // Returns { mfaRequired, challenge } when the password was right but a code is needed (5D-1).
  const login = useCallback(async (email, password) => {
    const { data } = await authApi.login(email, password);
    if (data.mfaRequired) return data;
    setState({ status: 'authenticated', me: data, sessionExpired: false, error: null });
    return null;
  }, []);

  const verifyMfa = useCallback(async (challenge, code) => {
    const { data } = await authApi.verifyMfa(challenge, code);
    setState({ status: 'authenticated', me: data, sessionExpired: false, error: null });
  }, []);

  const logout = useCallback(async () => {
    clearReauthToken();
    try {
      await authApi.logout();
    } finally {
      setState({ status: 'anonymous', me: null, sessionExpired: false, error: null });
    }
  }, []);

  const refresh = useCallback(() => {
    setState((prev) => ({ ...prev, status: prev.me ? prev.status : 'loading' }));
    return applyMe(authApi.fetchMe());
  }, [applyMe]);

  const value = useMemo(() => {
    const permissions = new Set(state.me?.permissions ?? []);
    return { ...state, login, verifyMfa, logout, refresh, hasPermission: (key) => permissions.has(key) };
  }, [state, login, verifyMfa, logout, refresh]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
