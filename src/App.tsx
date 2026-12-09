/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Footer } from './components/Footer';
import { GalleryLightbox, MapModal, PrivacyModal } from './components/Modals';
import { Navbar } from './components/Navbar';
import { NavigationProvider, useNavigation } from './context/NavigationContext';
import { GalleryItem } from './data/garageData';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { GalleryPage } from './pages/GalleryPage';
import { HomePage } from './pages/HomePage';
import { RegisterPage } from './pages/RegisterPage';
import { ServicesPage } from './pages/ServicesPage';

function AppContent() {
  const { currentRoute, navigate } = useNavigation();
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
      case '/register':
        return <RegisterPage />;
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
        <AppContent />
      </NavigationProvider>
    </MotionConfig>
  );
}
