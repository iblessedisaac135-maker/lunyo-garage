import { ArrowRight } from 'lucide-react';
import { About } from '../components/About';
import { PageHeader } from '../components/PageHeader';
import { PageLink } from '../context/NavigationContext';
import { GARAGE_INFO, MISSION_VISION } from '../data/garageData';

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
        eyebrow="About Entebbe Central Garage"
        currentPageLabel="About Us"
        title="Craftsmanship, Practical Diagnostics & Local Trust in Entebbe"
        description={`Located at ${GARAGE_INFO.verifiedLocation}, Entebbe Central Garage focuses on reliable vehicle care without guesswork or hidden surprises.`}
      />

      <About onOpenMapModal={onOpenMapModal} />

      {/* Corporate Mission & Vision */}
      <section className="border-t border-white/10 bg-[#09090B] py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
              <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                Purpose &amp; Direction
              </p>
            </div>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl">
              Our Mission &amp; Vision
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            <article className="relative overflow-hidden rounded-lg border border-[#D4AF37]/30 bg-[#111115] p-8">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-[#D4AF37] via-[#D4AF37]/40 to-transparent"
              />
              <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                {MISSION_VISION.mission.label}
              </p>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#F5F3EE]">
                {MISSION_VISION.mission.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
                {MISSION_VISION.mission.body}
              </p>
            </article>

            <article className="relative overflow-hidden rounded-lg border border-white/15 bg-[#111115] p-8">
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-white/40 via-white/15 to-transparent"
              />
              <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                {MISSION_VISION.vision.label}
              </p>
              <h3 className="mt-3 font-display text-2xl font-semibold text-[#F5F3EE]">
                {MISSION_VISION.vision.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
                {MISSION_VISION.vision.body}
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Workshop Workflow */}
      <section className="border-t border-white/10 bg-[#101014] py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-8 sm:flex-row sm:items-end">
            <div>
              <div className="flex items-center gap-3">
                <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  How We Work
                </p>
              </div>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE]">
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
                className="rounded-lg border border-white/10 bg-[#0B0B0E] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37]/50"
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
