import { ExternalLink, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { PageLink, PageRoute, useNavigation } from '../context/NavigationContext';
import { GARAGE_INFO, SOCIAL_LINKS } from '../data/garageData';

interface FooterProps {
  onOpenMapModal: () => void;
  onOpenPrivacyModal: () => void;
}

const FOOTER_LINKS: Array<{ label: string; to: PageRoute }> = [
  { label: 'Home', to: '/' },
  { label: 'About Us', to: '/about' },
  { label: 'Our Services', to: '/services' },
  { label: 'Gallery', to: '/gallery' },
  { label: 'Contact Us', to: '/contact' },
  { label: 'Customer Sign In', to: '/login' },
  { label: 'Customer Sign-Up', to: '/register' },
];

export function Footer({ onOpenMapModal, onOpenPrivacyModal }: FooterProps) {
  const { currentRoute } = useNavigation();
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-[#D4AF37]/20 bg-[#050507] py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          {/* Brand & Social */}
          <div className="md:col-span-4">
            <PageLink
              to="/"
              className="font-display text-lg font-bold tracking-wide text-[#F5F3EE]"
            >
              ENTEBBE <span className="text-[#D4AF37]">CENTRAL GARAGE</span>
            </PageLink>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#A8A29E]">
              {GARAGE_INFO.verifiedLocation}. Automotive diagnostics, servicing, mechanical
              repairs, and bodywork.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#D6D3CD]">
              {SOCIAL_LINKS.map((social) => (
                <a
                  key={social.id}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-[#D4AF37]"
                >
                  <span>{social.label}</span>
                  <ExternalLink className="h-3 w-3 text-[#D4AF37]/70" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          {/* Pages */}
          <div className="md:col-span-3">
            <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Pages
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-[#D6D3CD]">
              {FOOTER_LINKS.map((link) => {
                const isActive = currentRoute === link.to;
                return (
                  <li key={link.to}>
                    <PageLink
                      to={link.to}
                      aria-current={isActive ? 'page' : undefined}
                      className={`transition-colors hover:text-[#D4AF37] ${
                        isActive ? 'font-semibold text-[#D4AF37]' : ''
                      }`}
                    >
                      {link.label}
                    </PageLink>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Official Contact Information */}
          <div className="md:col-span-5">
            <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Contact Information
            </h4>
            <ul className="mt-4 space-y-3 text-sm text-[#D6D3CD]">
              <li className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                <a
                  href={GARAGE_INFO.phoneHref}
                  className="font-mono tabular-nums transition-colors hover:text-[#D4AF37]"
                >
                  {GARAGE_INFO.phoneDisplay}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MessageCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                  aria-hidden="true"
                />
                <a
                  href={GARAGE_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono tabular-nums transition-colors hover:text-[#D4AF37]"
                >
                  WhatsApp: {GARAGE_INFO.whatsappDisplay}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                <a
                  href={GARAGE_INFO.emailHref}
                  className="break-all transition-colors hover:text-[#D4AF37]"
                >
                  {GARAGE_INFO.emailDisplay}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                <div className="space-y-1">
                  <p>{GARAGE_INFO.verifiedLocation}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <a
                      href={GARAGE_INFO.googleMapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#D4AF37] hover:underline"
                    >
                      <span>Google Maps</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={onOpenMapModal}
                      className="text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
                    >
                      Directions Info
                    </button>
                    <button
                      type="button"
                      onClick={onOpenPrivacyModal}
                      className="text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
                    >
                      Privacy Notice
                    </button>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-[#A8A29E] sm:flex-row sm:items-center">
          <p>
            &copy; {year} {GARAGE_INFO.businessName}. All rights reserved.
          </p>
          <p>
            {GARAGE_INFO.verifiedLocation} · {GARAGE_INFO.timezoneLabel}
          </p>
        </div>
      </div>
    </footer>
  );
}
