import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch, getToken, setToken } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, type = 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const refreshMe = useCallback(async () => {
    const tok = getToken();
    if (!tok) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await apiFetch('/auth/me');
      setUser(data.user);
      setProfile(data.profile);
      return data;
    } catch {
      setToken('');
      setUser(null);
      setProfile(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const applySession = useCallback((data) => {
    if (data?.token) setToken(data.token);
    setUser(data?.user || null);
    setProfile(data?.profile || null);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getToken()) await apiFetch('/auth/logout', { method: 'POST' });
    } catch {}
    setToken('');
    setUser(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, profile, loading, refreshMe, applySession, logout, notify, setProfile, setUser }}>
      {children}
      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
