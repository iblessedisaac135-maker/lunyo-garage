import { ArrowRight, ExternalLink, MapPin, MessageCircle, Phone } from 'lucide-react';
import { PageLink } from '../context/NavigationContext';
import { GARAGE_INFO, HERO_IMAGE } from '../data/garageData';
import { SafeImage } from './SafeImage';

interface HeroProps {
  onOpenMapModal: () => void;
}

export function Hero({ onOpenMapModal }: HeroProps) {
  return (
    <section
      id="home"
      className="relative flex min-h-[88vh] flex-col justify-between overflow-hidden pt-16"
    >
      {/* Background Media + Measured Corporate Scrim */}
      <div className="absolute inset-0 z-0">
        <SafeImage
          src={HERO_IMAGE}
          alt="Entebbe Central Garage automotive service bay in Entebbe with a dark SUV under warm overhead lights"
          className="h-full w-full object-cover object-center"
          fallbackTitle="Entebbe Central Garage Service Bay"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#09090B] via-[#09090B]/90 to-[#09090B]/40"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-transparent to-[#09090B]/50"
        />
      </div>

      {/* Foreground Executive Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 items-center px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
        <div className="max-w-2xl">
          {/* Unboxed Location Eyebrow */}
          <div className="mb-5 flex items-center gap-3">
            <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]" />
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold tracking-wider text-[#D4AF37] uppercase sm:text-sm">
              <span>{GARAGE_INFO.shortLocation}</span>
              <span aria-hidden="true" className="text-[#D4AF37]/50">
                ·
              </span>
              <span>{GARAGE_INFO.landmark}</span>
            </p>
          </div>

          <h1
            className="font-display font-bold tracking-tight text-[#F5F3EE]"
            style={{
              fontSize: 'clamp(2.35rem, 4.5vw, 3.85rem)',
              lineHeight: 1.1,
              textWrap: 'balance',
            }}
          >
            Precision Diagnostics &amp; Trusted Auto Care in{' '}
            <span className="text-[#D4AF37]">Entebbe</span>
          </h1>

          <p className="mt-6 max-w-xl text-base leading-relaxed text-[#D6D3CD] sm:text-lg">
            Entebbe Central Garage delivers methodical fault finding, mechanical repairs, routine servicing,
            and bodywork—backed by clear inspection findings and direct access to our workshop team.
          </p>

          {/* Primary Decision Block */}
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <PageLink
              to="/contact"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-7 py-3 text-sm font-semibold text-[#09090B] whitespace-nowrap shrink-0 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              <span>Contact Us</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>

            <a
              href={GARAGE_INFO.whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/50 bg-[#09090B]/70 px-6 py-3 text-sm font-semibold text-[#F5F3EE] whitespace-nowrap shrink-0 backdrop-blur-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#D4AF37] hover:text-[#D4AF37] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              <MessageCircle className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <span>Book via WhatsApp</span>
            </a>

            <PageLink
              to="/services"
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 px-2 py-3 text-sm font-semibold text-[#D6D3CD] whitespace-nowrap shrink-0 transition-colors hover:text-[#D4AF37]"
            >
              <span>Explore Services</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>

            <PageLink
              to="/register"
              className="inline-flex min-h-[46px] items-center justify-center gap-1.5 px-2 py-3 text-sm font-semibold text-[#D4AF37] whitespace-nowrap shrink-0 transition-colors hover:text-[#E5C158]"
            >
              <span>Customer Sign-Up</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </PageLink>
          </div>

          {/* Direct Customer Contact Strip */}
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-sm">
            <a
              href={GARAGE_INFO.phoneHref}
              className="inline-flex min-h-[40px] items-center gap-2 text-[#D6D3CD] transition-colors hover:text-[#D4AF37]"
            >
              <Phone className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <span className="font-mono tabular-nums">{GARAGE_INFO.phoneDisplay}</span>
            </a>

            <a
              href={GARAGE_INFO.googleMapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-2 text-[#D6D3CD] transition-colors hover:text-[#D4AF37]"
            >
              <MapPin className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <span>Open Google Maps</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#D4AF37]/70" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={onOpenMapModal}
              className="inline-flex min-h-[40px] items-center gap-2 text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
            >
              <span>Directions Info</span>
            </button>
          </div>
        </div>
      </div>

      {/* Full-Width Executive Grounding Strip */}
      <div className="relative z-10 border-t border-white/10 bg-[#0D0D10]/92 backdrop-blur-md">
        <div className="mx-auto grid max-w-6xl grid-cols-1 divide-y divide-white/10 px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-6 lg:px-8">
          <div className="py-5 sm:pr-6">
            <p className="text-xs font-semibold tracking-wide text-[#D4AF37] uppercase">
              Verified Location
            </p>
            <p className="mt-1.5 text-sm font-medium text-[#F5F3EE]">
              {GARAGE_INFO.verifiedLocation}
            </p>
          </div>
          <div className="py-5 sm:px-6">
            <p className="text-xs font-semibold tracking-wide text-[#D4AF37] uppercase">
              Inspection Standard
            </p>
            <p className="mt-1.5 text-sm text-[#D6D3CD]">
              Clear findings and repair scope confirmed with you before work starts
            </p>
          </div>
          <div className="py-5 sm:pl-6">
            <p className="text-xs font-semibold tracking-wide text-[#D4AF37] uppercase">
              Workshop Hours
            </p>
            <p className="mt-1.5 font-mono text-sm tabular-nums text-[#F5F3EE]">
              {GARAGE_INFO.openingHours}
            </p>
            <p className="mt-0.5 text-xs text-[#A8A29E]">
              Hours {GARAGE_INFO.confirmationNote.toLowerCase()}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
