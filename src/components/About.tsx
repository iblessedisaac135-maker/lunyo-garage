import { ArrowRight, MapPin } from 'lucide-react';
import { PageLink } from '../context/NavigationContext';
import { ABOUT_IMAGE, GARAGE_INFO } from '../data/garageData';
import { SafeImage } from './SafeImage';

interface AboutProps {
  onOpenMapModal: () => void;
}

const COMMITMENTS = [
  {
    title: 'Clear Diagnostic Notes',
    detail: 'We walk you through mechanical findings and options before starting repairs.',
  },
  {
    title: 'Practical Workshop Care',
    detail: 'Focused on everyday commuters, 4x4 SUVs, and fleet vehicles around Entebbe.',
  },
  {
    title: 'Accessible Location',
    detail: 'Conveniently situated near Kambarage / Nyerere Barracks, Entebbe, Uganda.',
  },
  {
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
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[340px] overflow-hidden rounded-lg border border-[#D4AF37]/25 bg-[#09090B]">
              <SafeImage
                src={ABOUT_IMAGE}
                alt="Technician inspecting an open vehicle engine bay inside Lunyo Garage"
                className="h-full w-full object-cover lg:h-full"
                fallbackTitle="Workshop Craftsmanship"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#09090B]/90 via-transparent to-transparent"
              />
              <div className="absolute right-0 bottom-0 left-0 p-6">
                <p className="text-xs font-medium text-[#D4AF37]">Entebbe Workshop</p>
                <p className="mt-1 text-sm font-medium text-[#F5F3EE]">
                  {GARAGE_INFO.verifiedLocation}
                </p>
              </div>
            </div>
          </div>

          {/* Right Narrative Column */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              About Us
            </p>
            <h2
              className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
              style={{ textWrap: 'balance' }}
            >
              Honest Mechanical Work Built Around Transparency
            </h2>

            <p className="mt-5 text-base leading-relaxed text-[#D6D3CD]">
              At Lunyo Garage, we understand how vital a reliable vehicle is for daily life and
              travel across Entebbe and Kampala. Our workshop focuses on careful fault diagnosis,
              dependable servicing, and respectful communication with every vehicle owner.
            </p>
            <p className="mt-4 text-base leading-relaxed text-[#A8A29E]">
              Rather than rushing repairs or making vague promises, we inspect your vehicle,
              explain what requires attention now versus what can wait, and confirm work directly
              with you.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-5 border-t border-white/10 pt-8 sm:grid-cols-2">
              {COMMITMENTS.map((item) => (
                <div key={item.title}>
                  <h3 className="text-sm font-semibold text-[#F5F3EE]">{item.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#A8A29E]">{item.detail}</p>
                </div>
              ))}
            </div>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <PageLink
                to="/contact"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap shrink-0 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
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
