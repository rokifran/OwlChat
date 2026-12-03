import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';

export interface UserInfo {
  id: number;
  username: string;
  isAdmin: boolean;
  language: 'id' | 'en';
}

interface AuthState {
  user: UserInfo | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  setLanguage: (language: 'id' | 'en') => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/auth/me')
      .then(async (r) => {
        if (r.ok) {
          const data = (await r.json()) as { user: UserInfo };
          setUser(data.user);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (username: string, password: string): Promise<string | null> => {
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = (await r.json()) as { user?: UserInfo; error?: string };
    if (!r.ok) return data.error ?? 'Login gagal';
    setUser(data.user ?? null);
    return null;
  }, []);

  const logout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  // Bahasa UI (T20): update state lokal — endpoint PATCH dipanggil penelepon.
  const setLanguage = useCallback(
    (language: 'id' | 'en') =>
      setUser((u) => (u && u.language === language ? u : u ? { ...u, language } : u)),
    []
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setLanguage }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus di dalam AuthProvider');
  return ctx;
}
