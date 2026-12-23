import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '../shared/api.ts';
import { ApiError, SESSION_ENDED, api } from './api.ts';

interface Session {
  /** `undefined` selama pemeriksaan awal. */
  user: User | null | undefined;
  error: ApiError | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}
const SessionContext = createContext<Session>(null!);
export const useSession = () => useContext(SessionContext);
export const canManage = (user: User | null | undefined) => user?.role === 'admin' || user?.role === 'coordinator';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState<ApiError | null>(null);
  const refresh = useCallback(async () => {
    try {
      setUser(await api<User>('GET', '/me'));
      setError(null);
    } catch (e) {
      const failure = e as ApiError;
      if (failure.status === 401) {
        setUser(null);
        setError(null);
      } else setError(failure);
    }
  }, []);
  const logout = useCallback(async () => {
    await api('POST', '/logout');
    setUser(null);
  }, []);
  useEffect(() => {
    void refresh();
    const ended = () => setUser(null);
    window.addEventListener(SESSION_ENDED, ended);
    return () => window.removeEventListener(SESSION_ENDED, ended);
  }, [refresh]);
  return <SessionContext value={{ user, error, refresh, logout }}>{children}</SessionContext>;
}
