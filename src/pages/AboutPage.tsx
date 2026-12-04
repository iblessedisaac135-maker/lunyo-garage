import { ArrowRight } from 'lucide-react';
import { About } from '../components/About';
import { PageHeader } from '../components/PageHeader';
import { PageLink } from '../context/NavigationContext';
import { GARAGE_INFO } from '../data/garageData';

interface AboutPageProps {
  onOpenMapModal: () => void;
}

const WORKSHOP_STEPS = [
  {
    step: '01.',
    title: 'Initial Reception',
    description:
      'Share your vehicle symptoms, dashboard warning lights, or scheduled service needs at the workshop desk.',
  },
  {
    step: '02.',
    title: 'Workshop Inspection',
    description:
      'Our mechanics perform a practical visual and diagnostic check to identify the root cause.',
  },
  {
    step: '03.',
    title: 'Confirmed Scope',
    description:
      'Findings, parts options, and estimates are explained clearly so you can approve work before repairs proceed.',
  },
  {
    step: '04.',
    title: 'Checked Handover',
    description:
      'Completed work is reviewed against your request, with straightforward notes on what was serviced.',
  },
];

export function AboutPage({ onOpenMapModal }: AboutPageProps) {
  return (
    <>
      <PageHeader
        eyebrow="About Lunyo Garage"
        currentPageLabel="About Us"
        title="Craftsmanship, Practical Diagnostics & Local Trust in Entebbe"
        description={`Located at ${GARAGE_INFO.verifiedLocation}, Lunyo Garage focuses on reliable vehicle care without guesswork or hidden surprises.`}
      />

      <About onOpenMapModal={onOpenMapModal} />

      <section className="border-t border-white/10 bg-[#09090B] py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                How We Work
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#F5F3EE]">
                From Intake to Vehicle Handover
              </h2>
            </div>

            <PageLink
              to="/services"
              className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#D4AF37] whitespace-nowrap transition-colors hover:text-[#E5C158]"
            >
              <span>Explore Our Services</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {WORKSHOP_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-lg border border-white/10 bg-[#111115] p-6 transition-colors duration-200 hover:border-[#D4AF37]/50"
              >
                <span className="font-mono text-sm font-medium tabular-nums text-[#D4AF37]">
                  {item.step}
                </span>
                <h3 className="mt-3 text-base font-semibold text-[#F5F3EE]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#A8A29E]">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
