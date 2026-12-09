import { Contact } from '../components/Contact';
import { PageHeader } from '../components/PageHeader';
import { GARAGE_INFO } from '../data/garageData';

interface ContactPageProps {
  preselectedService: string;
  onOpenMapModal: () => void;
  onOpenPrivacyModal: () => void;
}

export function ContactPage({
  preselectedService,
  onOpenMapModal,
  onOpenPrivacyModal,
}: ContactPageProps) {
  return (
    <>
      <PageHeader
        eyebrow="Get in Touch"
        currentPageLabel="Contact Us"
        title="Contact Entebbe Central Garage & Prepare Your Service Request"
        description={`Visit us at ${GARAGE_INFO.verifiedLocation}, reach out directly by phone or WhatsApp, or prepare an inquiry draft below.`}
      />

      <Contact
        preselectedService={preselectedService}
        onOpenMapModal={onOpenMapModal}
        onOpenPrivacyModal={onOpenPrivacyModal}
      />
    </>
  );
}
