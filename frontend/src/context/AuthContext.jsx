// The session uses the backend's own JWT login. The token is the only thing kept
// in the browser; the user is always re-read from /auth/me.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/index.js';
import { UNAUTHORIZED_EVENT, getToken, setToken } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState(getToken() ? 'loading' : 'anonymous');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      setStatus('anonymous');
      return null;
    }
    try {
      const me = await authApi.me();
      setUser(me);
      setStatus('authenticated');
      setError(null);
      return me;
    } catch (err) {
      if (err.status === 401) return null; // handled by the event below
      if (err.status === 403) {
        // deactivated account
        setToken(null);
        setUser(null);
        setStatus('anonymous');
        setNotice(err.message);
        return null;
      }
      setError(err);
      setStatus((s) => (s === 'authenticated' ? s : 'error'));
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onUnauthorized = (event) => {
      setUser(null);
      setStatus('anonymous');
      setNotice(event.detail || 'Please log in again.');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    // Logging in or out in another tab applies here too
    const onStorage = () => refresh();
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
      window.removeEventListener('storage', onStorage);
    };
  }, [refresh]);

  const startSession = useCallback(({ token, user: nextUser }) => {
    setToken(token);
    setUser(nextUser);
    setStatus('authenticated');
    setNotice(null);
    return nextUser;
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      error,
      notice,
      refresh,
      setUser,
      clearNotice: () => setNotice(null),
      login: async (email, password, portal) => startSession(await authApi.login(email, password, portal)),
      register: async (body) => startSession(await authApi.register(body)),
      logout: () => {
        setToken(null);
        setUser(null);
        setStatus('anonymous');
        setNotice(null);
      },
      /** A deliberate log out: a fresh page load also drops everything held in memory. */
      signOut: () => {
        setToken(null);
        window.location.assign('/');
      },
      changePassword: async (current, next) => {
        const result = await authApi.changePassword(current, next);
        setToken(result.token); // every older token stops working
        return result.message;
      },
    }),
    [user, status, error, notice, refresh, startSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
