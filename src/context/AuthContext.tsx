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

  // Bearer token lives strictly in React memory (never persisted in localStorage/sessionStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [intendedRoute, setIntendedRoute] = useState<PageRoute | null>(null);
  const [authNotice, setAuthNotice] = useState<AuthNotice | null>(null);

  const sessionRef = useRef<AuthSession | null>(null);
  sessionRef.current = session;

  const clearAuthNotice = useCallback(() => {
    setAuthNotice(null);
  }, []);

  const establishSession = useCallback(
    (token: string, customer: CustomerAccount) => {
      setSession({ token, customer });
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

    if (activeToken) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${activeToken}`,
          },
        });
      } catch {
        // Client credentials are already cleared; ignore network errors on logout
      }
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

  // Route protection guard: block unauthenticated access to /dashboard & handle Back button
  useEffect(() => {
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
  }, [currentRoute, navigate, session]);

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
