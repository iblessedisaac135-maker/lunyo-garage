/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { About } from './components/About';
import { Contact } from './components/Contact';
import { Footer } from './components/Footer';
import { Gallery } from './components/Gallery';
import { Hero } from './components/Hero';
import { GalleryLightbox, MapModal, PrivacyModal } from './components/Modals';
import { Navbar } from './components/Navbar';
import { Services } from './components/Services';
import { GalleryItem } from './data/garageData';

export default function App() {
  const [preselectedService, setPreselectedService] = useState('');
  const [inspectedItem, setInspectedItem] = useState<GalleryItem | null>(null);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);

  const handleSelectService = (serviceTitle: string) => {
    setPreselectedService(serviceTitle);
    const contactEl = document.getElementById('contact');
    if (contactEl) {
      contactEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F5F3EE]">
      <Navbar />

      <main>
        <Hero onOpenMapModal={() => setMapModalOpen(true)} />
        <About onOpenMapModal={() => setMapModalOpen(true)} />
        <Services onSelectService={handleSelectService} />
        <Gallery onInspectItem={(item) => setInspectedItem(item)} />
        <Contact
          preselectedService={preselectedService}
          onOpenMapModal={() => setMapModalOpen(true)}
          onOpenPrivacyModal={() => setPrivacyModalOpen(true)}
        />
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
