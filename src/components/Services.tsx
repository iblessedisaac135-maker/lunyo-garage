import { ArrowRight } from 'lucide-react';
import { SERVICES_LIST } from '../data/garageData';

interface ServicesProps {
  onSelectService: (serviceTitle: string) => void;
}

export function Services({ onSelectService }: ServicesProps) {
  return (
    <section id="services" className="border-t border-white/10 bg-[#09090B] py-20 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-10 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Our Services
            </p>
            <h2
              className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Core Maintenance, Diagnostics &amp; Repair Capabilities
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#A8A29E]">
            Select any service below to open an inquiry with our workshop desk. Final scope, parts
            availability, and pricing are confirmed by management after inspecting your vehicle.
          </p>
        </div>

        {/* Asymmetric Bento Grid */}
        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {SERVICES_LIST.map((service) => (
            <article
              key={service.id}
              className={`flex flex-col justify-between rounded-lg border p-7 transition-all duration-200 hover:-translate-y-0.5 ${
                service.featured
                  ? 'border-[#D4AF37]/30 bg-[#141418] md:col-span-2 lg:col-span-2'
                  : 'border-white/10 bg-[#111115]'
              } hover:border-[#D4AF37]/60`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-mono text-sm font-medium tabular-nums text-[#D4AF37]">
                    {service.index}
                  </span>
                </div>

                <h3 className="mt-3 text-xl font-semibold text-[#F5F3EE]">{service.title}</h3>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#D6D3CD]">
                  {service.summary}
                </p>

                <ul className="mt-5 grid grid-cols-1 gap-2 border-t border-white/10 pt-4 text-sm text-[#A8A29E] sm:grid-cols-2">
                  {service.scope.map((point) => (
                    <li key={point} className="flex items-center gap-2">
                      <span aria-hidden="true" className="text-[#D4AF37]">
                        ·
                      </span>
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 pt-2">
                <button
                  type="button"
                  onClick={() => onSelectService(service.title)}
                  className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#D4AF37] transition-colors hover:text-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
                >
                  <span>Inquire About Service</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
