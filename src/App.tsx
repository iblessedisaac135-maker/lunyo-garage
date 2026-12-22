/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Footer } from './components/Footer';
import { GalleryLightbox, MapModal, PrivacyModal } from './components/Modals';
import { Navbar } from './components/Navbar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NavigationProvider, useNavigation } from './context/NavigationContext';
import { GalleryItem } from './data/garageData';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { DashboardPage } from './pages/DashboardPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { GalleryPage } from './pages/GalleryPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ServicesPage } from './pages/ServicesPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { WorkshopPage } from './pages/WorkshopPage';

function AppContent() {
  const { currentRoute, navigate } = useNavigation();
  const { isAuthenticated, isCustomer, isWorkshopStaff, sessionRestoring } = useAuth();
  const [preselectedService, setPreselectedService] = useState('');
  const [inspectedItem, setInspectedItem] = useState<GalleryItem | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);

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
          return (
            <div className="flex min-h-[60vh] items-center justify-center bg-[#09090B] px-4 text-sm text-[#D6D3CD]">
              Verifying your session...
            </div>
          );
        }
        return isAuthenticated && isCustomer ? <DashboardPage /> : <LoginPage />;
      case '/workshop':
        if (sessionRestoring) {
          return (
            <div className="flex min-h-[60vh] items-center justify-center bg-[#09090B] px-4 text-sm text-[#D6D3CD]">
              Verifying workshop session...
            </div>
          );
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
      <Navbar />

      <main className="flex-1">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            {renderPage()}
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
    <MotionConfig reducedMotion="user">
      <NavigationProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </NavigationProvider>
    </MotionConfig>
  );
}
