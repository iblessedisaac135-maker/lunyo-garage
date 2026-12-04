import { ArrowRight } from 'lucide-react';
import { Gallery } from '../components/Gallery';
import { PageHeader } from '../components/PageHeader';
import { PageLink } from '../context/NavigationContext';
import { GARAGE_INFO, GalleryItem } from '../data/garageData';

interface GalleryPageProps {
  onInspectItem: (item: GalleryItem) => void;
}

export function GalleryPage({ onInspectItem }: GalleryPageProps) {
  return (
    <>
      <PageHeader
        eyebrow="Visual Showcase"
        currentPageLabel="Gallery"
        title="Workshop Bays, Diagnostics & Vehicle Care Gallery"
        description="Filter by Garage Exterior, Mechanics Working, Vehicles Being Repaired, or Garage Interior, or click any photograph to view it in full detail."
      />

      <Gallery onInspectItem={onInspectItem} />

      <section className="border-t border-white/10 bg-[#09090B] py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div>
            <p className="text-sm font-medium text-[#F5F3EE]">
              Want to schedule a service or visit our bay in person?
            </p>
            <p className="mt-1 text-xs text-[#A8A29E]">{GARAGE_INFO.verifiedLocation}</p>
          </div>
          <PageLink
            to="/contact"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158]"
          >
            <span>Book or Contact Us</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </PageLink>
        </div>
      </section>
    </>
  );
}
