import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

export type PageRoute =
  | '/'
  | '/about'
  | '/services'
  | '/gallery'
  | '/contact'
  | '/login'
  | '/register'
  | '/forgot-password'
  | '/reset-password'
  | '/verify-email'
  | '/dashboard'
  | '/workshop';

export const VALID_ROUTES: PageRoute[] = [
  '/',
  '/about',
  '/services',
  '/gallery',
  '/contact',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/dashboard',
  '/workshop',
];

export const ROUTE_META: Record<PageRoute, { title: string; navLabel: string }> = {
  '/': {
    title: 'Entebbe Central Garage | Automotive Care in Entebbe, Uganda',
    navLabel: 'Home',
  },
  '/about': {
    title: 'About Us | Entebbe Central Garage',
    navLabel: 'About',
  },
  '/services': {
    title: 'Our Services | Entebbe Central Garage',
    navLabel: 'Services',
  },
  '/gallery': {
    title: 'Gallery | Entebbe Central Garage',
    navLabel: 'Gallery',
  },
  '/contact': {
    title: 'Contact Us | Entebbe Central Garage',
    navLabel: 'Contact',
  },
  '/login': {
    title: 'Customer Sign In | Entebbe Central Garage',
    navLabel: 'Sign In',
  },
  '/register': {
    title: 'Customer Sign-Up | Entebbe Central Garage',
    navLabel: 'Customer Sign-Up',
  },
  '/forgot-password': {
    title: 'Forgot Password | Entebbe Central Garage',
    navLabel: 'Forgot Password',
  },
  '/reset-password': {
    title: 'Set New Password | Entebbe Central Garage',
    navLabel: 'Set New Password',
  },
  '/verify-email': {
    title: 'Verify Email Change | Entebbe Central Garage',
    navLabel: 'Verify Email',
  },
  '/dashboard': {
    title: 'Customer Dashboard | Entebbe Central Garage',
    navLabel: 'My Account',
  },
  '/workshop': {
    title: 'Workshop Portal | Entebbe Central Garage',
    navLabel: 'Workshop Portal',
  },
};

function normalizePath(pathname: string): PageRoute {
  const cleaned = pathname.replace(/\/+$/, '') || '/';
  if (VALID_ROUTES.includes(cleaned as PageRoute)) {
    return cleaned as PageRoute;
  }
  return '/';
}

export interface NavigateOptions {
  replace?: boolean;
}

interface NavigationContextValue {
  currentRoute: PageRoute;
  navigate: (to: PageRoute, options?: NavigateOptions) => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [currentRoute, setCurrentRoute] = useState<PageRoute>(() =>
    normalizePath(window.location.pathname),
  );

  const navigate = useCallback((to: PageRoute, options?: NavigateOptions) => {
    const target = normalizePath(to);
    if (options?.replace) {
      window.history.replaceState({ route: target }, '', target);
    } else if (window.location.pathname !== target) {
      window.history.pushState({ route: target }, '', target);
    }
    setCurrentRoute(target);
    window.scrollTo({ top: 0, behavior: options?.replace ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentRoute(normalizePath(window.location.pathname));
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    document.title = ROUTE_META[currentRoute].title;
  }, [currentRoute]);

  return (
    <NavigationContext.Provider value={{ currentRoute, navigate }}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigation() {
  const ctx = useContext(NavigationContext);
  if (!ctx) {
    throw new Error('useNavigation must be used within a NavigationProvider');
  }
  return ctx;
}

interface PageLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: PageRoute;
  children: ReactNode;
}

export function PageLink({ to, onClick, children, ...rest }: PageLinkProps) {
  const { navigate } = useNavigation();

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onClick?.(e);
    navigate(to);
  };

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
