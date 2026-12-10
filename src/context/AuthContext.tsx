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
import { PageRoute, useNavigation } from './NavigationContext';

export interface AuthSession {
  token: string;
  customer: CustomerAccount;
}

export interface AuthNotice {
  type: 'success' | 'info';
  message: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  sessionRestoring: boolean;
  isAuthenticated: boolean;
  intendedRoute: PageRoute | null;
  authNotice: AuthNotice | null;
  clearAuthNotice: () => void;
  setIntendedRoute: (route: PageRoute | null) => void;
  establishSession: (token: string, customer: CustomerAccount) => void;
  updateSessionCustomer: (customer: CustomerAccount) => void;
  signOut: () => Promise<void>;
  forceClearExpiredSession: () => void;
  clearSessionAfterPasswordReset: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { currentRoute, navigate } = useNavigation();

  // Session can hold an optional short-lived token in memory and relies on the server HttpOnly cookie across page refreshes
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
        const response = await fetch('/api/auth/session', {
          method: 'GET',
          credentials: 'include',
        });

        if (!active) return;

        if (response.ok) {
          const data = await response.json().catch(() => ({}));
          if (data?.authenticated && data?.customer) {
            setSession({ token: '', customer: data.customer });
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
      setSession({ token, customer });
      setSessionRestoring(false);
      setAuthNotice(null);
      const destination =
        intendedRoute &&
        intendedRoute !== '/login' &&
        intendedRoute !== '/register' &&
        intendedRoute !== '/forgot-password' &&
        intendedRoute !== '/reset-password'
          ? intendedRoute
          : '/dashboard';
      setIntendedRoute(null);
      navigate(destination, { replace: true });
    },
    [intendedRoute, navigate],
  );

  const updateSessionCustomer = useCallback((customer: CustomerAccount) => {
    setSession((prev) => (prev ? { ...prev, customer } : null));
  }, []);

  const clearLocalCredentials = useCallback(
    (notice: AuthNotice | null, redirectTo: PageRoute = '/login') => {
      sessionRef.current = null;
      setSession(null);
      setIntendedRoute(null);
      setAuthNotice(notice);
      // Replace history entry so browser back button cannot resurrect a protected view
      navigate(redirectTo, { replace: true });
    },
    [navigate],
  );

  const signOut = useCallback(async () => {
    const activeToken = sessionRef.current?.token;
    clearLocalCredentials(
      {
        type: 'success',
        message: 'You have been signed out securely.',
      },
      '/login',
    );

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: activeToken
          ? {
              Authorization: `Bearer ${activeToken}`,
            }
          : undefined,
      });
    } catch {
      // Client credentials are already cleared; ignore network errors on logout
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

  // Route protection guard: waits for HttpOnly session check before redirecting /dashboard
  useEffect(() => {
    if (sessionRestoring) return;

    if (currentRoute === '/dashboard' && !session) {
      setIntendedRoute('/dashboard');
      setAuthNotice({
        type: 'info',
        message: 'Please sign in to access your private customer dashboard.',
      });
      navigate('/login', { replace: true });
    } else if (currentRoute === '/login' && session) {
      navigate('/dashboard', { replace: true });
    }
  }, [currentRoute, navigate, session, sessionRestoring]);

  // Prevent browser back-forward cache (bfcache) from showing stale protected UI after sign-out
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !sessionRef.current && window.location.pathname === '/dashboard') {
        clearLocalCredentials(
          {
            type: 'info',
            message: 'Session ended. Please sign in to view your customer dashboard.',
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
        intendedRoute,
        authNotice,
        clearAuthNotice,
        setIntendedRoute,
        establishSession,
        updateSessionCustomer,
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
