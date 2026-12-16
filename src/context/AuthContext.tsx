import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { CustomerAccount } from '../components/CustomerSignUpForm';
import { apiFetchJson } from '../shared/apiFetch';
import { PageRoute, useNavigation } from './NavigationContext';

export type WorkshopRole = 'mechanic' | 'manager' | 'admin' | 'super_admin' | 'staff';

export interface StaffAccount {
  id: number;
  userId: number;
  fullName: string;
  email: string;
  phoneE164: string;
  role: WorkshopRole;
  status: 'active' | 'inactive' | 'suspended';
  adminCode?: string | null;
  department?: string | null;
  staffCode: string | null;
  jobTitle: string | null;
  specialization: string | null;
  lastLoginAtEatDisplay?: string | null;
}

export interface AuthSession {
  token: string;
  customer: CustomerAccount | null;
  staffUser: StaffAccount | null;
}

export interface AuthNotice {
  type: 'success' | 'info';
  message: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  sessionRestoring: boolean;
  isAuthenticated: boolean;
  isCustomer: boolean;
  isWorkshopStaff: boolean;
  intendedRoute: PageRoute | null;
  authNotice: AuthNotice | null;
  clearAuthNotice: () => void;
  setIntendedRoute: (route: PageRoute | null) => void;
  establishSession: (token: string, customer: CustomerAccount) => void;
  establishStaffSession: (token: string, staffUser: StaffAccount) => void;
  updateSessionCustomer: (customer: CustomerAccount) => void;
  updateStaffSessionCredentials: (updates: { email?: string; token?: string }) => void;
  signOut: () => Promise<void>;
  forceClearExpiredSession: () => void;
  clearSessionAfterPasswordReset: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isWorkshopUserRole(role: unknown): role is WorkshopRole {
  return (
    role === 'mechanic' ||
    role === 'manager' ||
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'staff'
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { currentRoute, navigate } = useNavigation();

  const [session, setSession] = useState<AuthSession | null>(null);
  const [sessionRestoring, setSessionRestoring] = useState<boolean>(true);
  const [intendedRoute, setIntendedRoute] = useState<PageRoute | null>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);

  const sessionRef = useRef<AuthSession | null>(null);
  sessionRef.current = session;

  // Restore active HttpOnly cookie session on initial load / direct page refresh
  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const result = await apiFetchJson<{
          authenticated?: boolean;
          customer?: CustomerAccount;
          user?: StaffAccount;
        }>('/api/auth/session', {
          method: 'GET',
          retryOnTransient: true,
          timeoutMs: 22_000,
        });

        if (!active) return;

        if (result.ok) {
          const data = result.data;
          if (data?.authenticated && data?.customer) {
            setSession({ token: '', customer: data.customer, staffUser: null });
          } else if (data?.authenticated && data?.user && isWorkshopUserRole(data.user.role)) {
            setSession({ token: '', customer: null, staffUser: data.user });
          }
        }
      } catch {
        // Ignore network interruption on initial passive session probe
      } finally {
        if (active) {
          setSessionRestoring(false);
        }
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const establishSession = useCallback(
    (token: string, customer: CustomerAccount) => {
      setSession({ token, customer, staffUser: null });
      setSessionRestoring(false);
      setAuthNotice(null);
      const destination =
        intendedRoute &&
        intendedRoute !== '/login' &&
        intendedRoute !== '/register' &&
        intendedRoute !== '/forgot-password' &&
        intendedRoute !== '/reset-password' &&
        intendedRoute !== '/workshop'
          ? intendedRoute
          : '/dashboard';
      setIntendedRoute(null);
      navigate(destination, { replace: true });
    },
    [intendedRoute, navigate],
  );

  const establishStaffSession = useCallback(
    (token: string, staffUser: StaffAccount) => {
      setSession({ token, customer: null, staffUser });
      setSessionRestoring(false);
      setAuthNotice(null);
      const destination =
        intendedRoute === '/workshop' || (intendedRoute && intendedRoute !== '/dashboard')
          ? intendedRoute === '/login' ||
            intendedRoute === '/register' ||
            intendedRoute === '/forgot-password' ||
            intendedRoute === '/reset-password'
            ? '/workshop'
            : intendedRoute
          : '/workshop';
      setIntendedRoute(null);
      navigate(destination, { replace: true });
    },
    [intendedRoute, navigate],
  );

  const updateSessionCustomer = useCallback((customer: CustomerAccount) => {
    setSession((prev) => (prev ? { ...prev, customer } : null));
  }, []);

  const updateStaffSessionCredentials = useCallback(
    (updates: { email?: string; token?: string }) => {
      setSession((prev) => {
        if (!prev || !prev.staffUser) return prev;
        return {
          ...prev,
          token: updates.token !== undefined ? updates.token : prev.token,
          staffUser: {
            ...prev.staffUser,
            ...(updates.email !== undefined ? { email: updates.email } : {}),
          },
        };
      });
    },
    [],
  );

  const clearLocalCredentials = useCallback(
    (notice: AuthNotice | null, redirectTo: PageRoute = '/login') => {
      sessionRef.current = null;
      setSession(null);
      setIntendedRoute(null);
      setAuthNotice(notice);
      navigate(redirectTo, { replace: true });
    },
    [navigate],
  );

  const signOut = useCallback(async () => {
    const activeToken = sessionRef.current?.token;

    try {
      await apiFetchJson('/api/auth/logout', {
        method: 'POST',
        timeoutMs: 5_000,
        retryOnTransient: false,
        headers: activeToken
          ? {
              Authorization: `Bearer ${activeToken}`,
            }
          : undefined,
      });
    } catch {
      // Proceed to clear local credentials even if network fails
    } finally {
      clearLocalCredentials(
        {
          type: 'success',
          message: 'You have been signed out securely.',
        },
        '/login',
      );
    }
  }, [clearLocalCredentials]);

  const forceClearExpiredSession = useCallback(() => {
    clearLocalCredentials(
      {
        type: 'info',
        message: 'Your session expired or was signed out. Please sign in again.',
      },
      '/login',
    );
  }, [clearLocalCredentials]);

  const clearSessionAfterPasswordReset = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    setIntendedRoute(null);
    setAuthNotice({
      type: 'success',
      message: 'Password reset successful! Please log in with your new password.',
    });
  }, []);

  // Route protection guard separating customer (/dashboard) and staff/mechanic/admin (/workshop)
  useEffect(() => {
    if (sessionRestoring) return;

    if (currentRoute === '/dashboard') {
      if (!session) {
        setIntendedRoute('/dashboard');
        setAuthNotice({
          type: 'info',
          message: 'Please sign in to access your private customer dashboard.',
        });
        navigate('/login', { replace: true });
      } else if (session.staffUser && !session.customer) {
        navigate('/workshop', { replace: true });
      }
    } else if (currentRoute === '/workshop') {
      if (!session) {
        setIntendedRoute('/workshop');
        setAuthNotice({
          type: 'info',
          message: 'Please sign in with your staff, mechanic, or administrator account.',
        });
        navigate('/login', { replace: true });
      } else if (session.customer && !session.staffUser) {
        navigate('/dashboard', { replace: true });
      }
    } else if (currentRoute === '/login' && session) {
      navigate(session.staffUser ? '/workshop' : '/dashboard', { replace: true });
    }
  }, [currentRoute, navigate, session, sessionRestoring]);

  // Prevent bfcache from showing stale protected UI after sign-out
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (
        event.persisted &&
        !sessionRef.current &&
        (window.location.pathname === '/dashboard' || window.location.pathname === '/workshop')
      ) {
        clearLocalCredentials(
          {
            type: 'info',
            message: 'Session ended. Please sign in to continue.',
          },
          '/login',
        );
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [clearLocalCredentials]);

  return (
    <AuthContext.Provider
      value={{
        session,
        sessionRestoring,
        isAuthenticated: Boolean(session),
        isCustomer: Boolean(session?.customer),
        isWorkshopStaff: Boolean(session?.staffUser),
        intendedRoute,
        authNotice,
        clearAuthNotice,
        setIntendedRoute,
        establishSession,
        establishStaffSession,
        updateSessionCustomer,
        updateStaffSessionCredentials,
        signOut,
        forceClearExpiredSession,
        clearSessionAfterPasswordReset,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
