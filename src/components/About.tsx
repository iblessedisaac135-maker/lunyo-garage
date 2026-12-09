import { ArrowRight, MapPin } from 'lucide-react';
import { PageLink } from '../context/NavigationContext';
import { ABOUT_IMAGE, GARAGE_INFO } from '../data/garageData';
import { SafeImage } from './SafeImage';

interface AboutProps {
  onOpenMapModal: () => void;
}

const COMMITMENTS = [
  {
    index: '01.',
    title: 'Clear Diagnostic Notes',
    detail: 'We walk you through mechanical findings and options before repairs begin.',
  },
  {
    index: '02.',
    title: 'Practical Workshop Care',
    detail: 'Built for everyday commuters, 4x4 SUVs, and fleet vehicles in Entebbe.',
  },
  {
    index: '03.',
    title: 'Accessible Location',
    detail: 'Conveniently located near Kambarage / Nyerere Barracks, Entebbe, Uganda.',
  },
  {
    index: '04.',
    title: 'Direct Communication',
    detail: 'Speak directly with the workshop desk by phone, WhatsApp, or in person.',
  },
];

export function About({ onOpenMapModal }: AboutProps) {
  return (
    <section id="about" className="border-t border-white/10 bg-[#101014] py-20 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-stretch gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Left Visual Column */}
          <div className="lg:col-span-5">
            <div className="relative h-full min-h-[340px] overflow-hidden rounded-lg border border-[#D4AF37]/25 bg-[#09090B]">
              <SafeImage
                src={ABOUT_IMAGE}
                alt="Two Ugandan mechanics inspecting a silver Toyota SUV engine bay inside Entebbe Central Garage"
                className="h-full w-full object-cover lg:h-full"
                fallbackTitle="Workshop Craftsmanship"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#09090B]/92 via-transparent to-transparent"
              />
              <div className="absolute right-0 bottom-0 left-0 p-6">
                <p className="text-xs font-semibold tracking-wide text-[#D4AF37] uppercase">
                  Entebbe Workshop
                </p>
                <p className="mt-1 text-sm font-medium text-[#F5F3EE]">
                  {GARAGE_INFO.verifiedLocation}
                </p>
              </div>
            </div>
          </div>

          {/* Right Corporate Introduction */}
          <div className="flex flex-col justify-center lg:col-span-7">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/70" />
              <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                Who We Are
              </p>
            </div>
            <h2
              className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Honest Mechanical Work Built Around Transparency
            </h2>

            <p className="mt-5 text-base leading-relaxed text-[#D6D3CD]">
              At Entebbe Central Garage, we know how essential a dependable vehicle is for daily life and
              travel between Entebbe and Kampala. Our team prioritizes careful fault diagnosis,
              practical servicing, and straightforward communication with every motorist.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-[#A8A29E]">
              Rather than rushing repairs, we inspect your vehicle, clarify what needs immediate
              attention versus routine monitoring, and confirm scope directly with you.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {COMMITMENTS.map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-white/10 bg-[#0B0B0E] p-4 transition-colors duration-200 hover:border-[#D4AF37]/45"
                >
                  <span className="font-mono text-xs font-medium tabular-nums text-[#D4AF37]">
                    {item.index}
                  </span>
                  <h3 className="mt-1.5 text-sm font-semibold text-[#F5F3EE]">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#A8A29E]">{item.detail}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <PageLink
                to="/contact"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap shrink-0 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <span>Speak With Our Team</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </PageLink>
              <button
                type="button"
                onClick={onOpenMapModal}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm font-medium text-[#F5F3EE] whitespace-nowrap shrink-0 transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37] cursor-pointer"
              >
                <MapPin className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                <span>View Workshop Location</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
