/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { Footer } from './components/Footer';
import { GalleryLightbox, MapModal, PrivacyModal } from './components/Modals';
import { Navbar } from './components/Navbar';
import { NetworkStatusBanner } from './components/NetworkStatusBanner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NavigationProvider, PageRoute, useNavigation } from './context/NavigationContext';
import { GalleryItem } from './data/garageData';
import { HomePage } from './pages/HomePage';

const AboutPage = lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const ServicesPage = lazy(() =>
  import('./pages/ServicesPage').then((m) => ({ default: m.ServicesPage })),
);
const GalleryPage = lazy(() =>
  import('./pages/GalleryPage').then((m) => ({ default: m.GalleryPage })),
);
const ContactPage = lazy(() =>
  import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })),
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const VerifyEmailPage = lazy(() =>
  import('./pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const WorkshopPage = lazy(() =>
  import('./pages/WorkshopPage').then((m) => ({ default: m.WorkshopPage })),
);

const ROUTE_TITLES: Record<PageRoute, string> = {
  '/': 'Entebbe Central Garage | Automotive Care in Entebbe, Uganda',
  '/about': 'About Us | Entebbe Central Garage',
  '/services': 'Our Services | Entebbe Central Garage',
  '/gallery': 'Workshop Gallery | Entebbe Central Garage',
  '/contact': 'Contact & Booking | Entebbe Central Garage',
  '/login': 'Sign In | Entebbe Central Garage',
  '/register': 'Create Account | Entebbe Central Garage',
  '/forgot-password': 'Password Recovery | Entebbe Central Garage',
  '/reset-password': 'Reset Password | Entebbe Central Garage',
  '/verify-email': 'Verify Email | Entebbe Central Garage',
  '/dashboard': 'Customer Portal | Entebbe Central Garage',
  '/workshop': 'Workshop & Admin Portal | Entebbe Central Garage',
};

function RouteLoadingFallback({ label = 'Loading page...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[60vh] items-center justify-center gap-2.5 bg-[#09090B] px-4 text-sm text-[#D6D3CD]"
    >
      <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

function AppContent() {
  const { currentRoute, navigate } = useNavigation();
  const { isAuthenticated, isCustomer, isWorkshopStaff, sessionRestoring } = useAuth();
  const [preselectedService, setPreselectedService] = useState('');
  const [inspectedItem, setInspectedItem] = useState<GalleryItem | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);

  useEffect(() => {
    document.title = ROUTE_TITLES[currentRoute] ?? ROUTE_TITLES['/'];
  }, [currentRoute]);

  const handleSelectService = (serviceTitle: string) => {
    setPreselectedService(serviceTitle);
    navigate('/contact');
  };

  const renderPage = () => {
    switch (currentRoute) {
      case '/about':
        return <AboutPage onOpenMapModal={() => setMapModalOpen(true)} />;
      case '/services':
        return <ServicesPage onSelectService={handleSelectService} />;
      case '/gallery':
        return <GalleryPage onInspectItem={(item) => setInspectedItem(item)} />;
      case '/contact':
        return (
          <ContactPage
            preselectedService={preselectedService}
            onOpenMapModal={() => setMapModalOpen(true)}
            onOpenPrivacyModal={() => setPrivacyModalOpen(true)}
          />
        );
      case '/login':
        return <LoginPage />;
      case '/register':
        return <RegisterPage />;
      case '/forgot-password':
        return <ForgotPasswordPage />;
      case '/reset-password':
        return <ResetPasswordPage />;
      case '/verify-email':
        return <VerifyEmailPage />;
      case '/dashboard':
        if (sessionRestoring) {
          return <RouteLoadingFallback label="Verifying your session..." />;
        }
        return isAuthenticated && isCustomer ? <DashboardPage /> : <LoginPage />;
      case '/workshop':
        if (sessionRestoring) {
          return <RouteLoadingFallback label="Verifying workshop session..." />;
        }
        return isAuthenticated && isWorkshopStaff ? <WorkshopPage /> : <LoginPage />;
      case '/':
      default:
        return (
          <HomePage
            onOpenMapModal={() => setMapModalOpen(true)}
            onSelectService={handleSelectService}
            onInspectGalleryItem={(item) => setInspectedItem(item)}
          />
        );
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#09090B] text-[#F5F3EE]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-[#D4AF37] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#09090B]"
      >
        Skip to main content
      </a>

      <Navbar />
      <NetworkStatusBanner />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <Suspense fallback={<RouteLoadingFallback />}>{renderPage()}</Suspense>
          </motion.div>
        </AnimatePresence>
      </main>

      <Footer
        onOpenMapModal={() => setMapModalOpen(true)}
        onOpenPrivacyModal={() => setPrivacyModalOpen(true)}
      />

      <GalleryLightbox item={inspectedItem} onClose={() => setInspectedItem(null)} />
      <MapModal open={mapModalOpen} onClose={() => setMapModalOpen(false)} />
      <PrivacyModal open={privacyModalOpen} onClose={() => setPrivacyModalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <MotionConfig reducedMotion="user">
        <NavigationProvider>
          <AuthProvider>
            <AppContent />
          </AuthProvider>
        </NavigationProvider>
      </MotionConfig>
    </AppErrorBoundary>
  );
}
