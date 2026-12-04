import { ArrowRight, Phone } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Services } from '../components/Services';
import { PageLink } from '../context/NavigationContext';
import { GARAGE_INFO } from '../data/garageData';

interface ServicesPageProps {
  onSelectService: (serviceTitle: string) => void;
}

export function ServicesPage({ onSelectService }: ServicesPageProps) {
  return (
    <>
      <PageHeader
        eyebrow="Workshop Capabilities"
        currentPageLabel="Services"
        title="Automotive Maintenance, Diagnostics & Repair Services"
        description="Browse our core service areas below. Click any service to open the Contact page with your selected category prefilled."
      />

      <Services onSelectService={onSelectService} />

      <section className="border-t border-white/10 bg-[#101014] py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 lg:flex-row lg:items-center lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Before Your Visit
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold text-[#F5F3EE]">
              Not Sure Which Service Your Vehicle Needs?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#A8A29E]">
              Describe the symptoms or bring your vehicle to {GARAGE_INFO.verifiedLocation} for a
              diagnostic check. All appointment times are coordinated in {GARAGE_INFO.timezoneLabel}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PageLink
              to="/contact"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158]"
            >
              <span>Request an Inspection</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>
            <a
              href={GARAGE_INFO.phoneHref}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-white/15 px-4 py-2.5 text-sm font-medium text-[#F5F3EE] whitespace-nowrap transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37]"
            >
              <Phone className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <span>Call Workshop</span>
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
