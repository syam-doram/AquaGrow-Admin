import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { adminLogin as apiLogin, verifyAdminOtp, fetchAdminMe, clearAdminToken, getAdminToken, revokeAdminSession, continueAdminSession, type BackendUser } from '../services/aquagrowApi';
import type { ErpOtpChallenge } from '../components/FirebaseOtpPanel';
import { remainingSessionMs, useErpIdleWarning } from '../services/erpSession';

// ─── Admin sub-role type (stored in adminRole field on backend user) ──────────
export type AdminRole =
  | 'owner'
  | 'super_admin'
  | 'shop_admin'
  | 'finance_admin'
  | 'operations_admin'
  | 'sales_admin'
  | 'support_admin'
  | 'inventory_admin'
  | 'technical_admin'
  | 'hr_admin';

export interface AuthUser {
  id: string;
  name: string;
  phoneNumber: string;
  email?: string;
  role: AdminRole;        // mapped from backend adminRole (or 'super_admin' fallback)
  backendRole: string;    // raw backend role ('admin')
  permissions?: string[]; // resolved backend permissions (optional)
  location?: string;
  avatar: string;         // initials
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  error: string | null;
  login: (phoneNumber: string, password: string) => Promise<ErpOtpChallenge | null>;
  verifyOtp: (challengeId: string, firebaseToken: string) => Promise<void>;
  logout: () => void;
  isSuperAdmin: boolean;
  hasRole: (...roles: AdminRole[]) => boolean;
}

// ─── Map backend user → admin panel AuthUser ───────────────────────────────────
// The backend now stores the full admin role in `user.role` directly.
// Legacy accounts with role='admin' are treated as 'super_admin'.
function mapBackendUser(b: BackendUser): AuthUser {
  const rawRole = b.role as string;
  // Normalise legacy 'admin' → 'super_admin'; keep all other admin roles as-is
  const adminRole: AdminRole = rawRole === 'admin' ? 'super_admin' : (rawRole as AdminRole) || 'super_admin';
  const initials = b.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  return {
    id: b._id,
    name: b.name,
    phoneNumber: b.phoneNumber,
    email: b.email,
    role: adminRole,
    backendRole: rawRole,
    permissions: Array.isArray(b.permissions) ? b.permissions : undefined,
    location: b.location,
    avatar: initials,
  };
}

const SESSION_KEY = 'aquagrow_auth_user';

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: false,
  error: null,
  login: async () => null,
  verifyOtp: async () => {},
  logout: () => {},
  isSuperAdmin: false,
  hasRole: () => false,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clearLocal = useCallback(() => {
    clearAdminToken();
    sessionStorage.removeItem(SESSION_KEY);
    setUser(null);
  }, []);
  useEffect(() => {
    let cancelled = false;
    const token = getAdminToken();
    const left = remainingSessionMs();
    if (!token || (left !== null && left <= 0)) {
      clearLocal(); setInitializing(false); return;
    }
    fetchAdminMe().then(b => {
      if (!cancelled && token === getAdminToken()) setUser(mapBackendUser(b));
    }).catch(() => { if (!cancelled) clearLocal(); })
      .finally(() => { if (!cancelled) setInitializing(false); });
    return () => { cancelled = true; };
  }, [clearLocal]);
  useEffect(() => {
    window.addEventListener('aquagrow:admin-session-ended', clearLocal);
    return () => window.removeEventListener('aquagrow:admin-session-ended', clearLocal);
  }, [clearLocal]);

  const login = useCallback(async (phoneNumber: string, password: string): Promise<ErpOtpChallenge | null> => {
    setLoading(true); setError(null);
    try {
      const res = await apiLogin(phoneNumber, password);
      if ('otp_required' in res) return res;
      setUser(mapBackendUser(res.user)); return null;
    } catch (e: any) { setError(e.message || 'Login failed'); throw e; }
    finally { setLoading(false); }
  }, []);
  const verifyOtp = useCallback(async (challengeId: string, firebaseToken: string) => {
    const res = await verifyAdminOtp(challengeId, firebaseToken);
    setUser(mapBackendUser(res.user));
  }, []);
  const logout = useCallback(() => {
    void revokeAdminSession().catch(() => {}).finally(clearLocal);
  }, [clearLocal]);
  const remaining = useErpIdleWarning(Boolean(user), clearLocal);
  const [continueError, setContinueError] = useState('');
  const renew = async () => {
    try { await continueAdminSession(); setContinueError(''); }
    catch { setContinueError('Could not extend session. Sign in again if it expires.'); }
  };

  const isSuperAdmin =
    user?.role === 'super_admin' ||
    user?.role === 'owner' ||
    (user?.backendRole as string) === 'admin';
  const hasRole = (...roles: AdminRole[]) => !!user && roles.includes(user.role);

  return (
    <AuthContext.Provider value={{ user, loading, error, login, verifyOtp, logout, isSuperAdmin, hasRole }}>
      {initializing ? <div className="p-6 text-center">Checking secure session…</div> : children}
      {user && remaining !== null && <div role="alert" className="fixed bottom-4 right-4 z-[9999] max-w-sm rounded-xl bg-amber-950 p-4 text-white shadow-xl">
        <p>Session expires in {Math.max(0, Math.ceil(remaining / 60000))} minute(s). Save your work.</p>
        {continueError && <p className="text-xs">{continueError}</p>}
        <button onClick={renew} className="mt-2 mr-3 rounded bg-amber-600 px-3 py-2 font-semibold">Continue session</button>
        <button onClick={logout} className="underline">Sign out</button>
      </div>}
    </AuthContext.Provider>
  );
};


export const useAuth = () => useContext(AuthContext);

// ─── Role display helpers (re-exported from roleConstants for backward compat) ─
export { ROLE_LABELS, ROLE_COLORS } from './roleConstants';

