import { GARAGE_INFO } from '../data/garageData';

interface FooterProps {
  onOpenMapModal: () => void;
  onOpenPrivacyModal: () => void;
}

export function Footer({ onOpenMapModal, onOpenPrivacyModal }: FooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-[#D4AF37]/20 bg-[#050507] py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <a href="#home" className="font-display text-lg font-bold tracking-wide text-[#F5F3EE]">
              LUNYO <span className="text-[#D4AF37]">GARAGE</span>
            </a>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#A8A29E]">
              {GARAGE_INFO.verifiedLocation}. Automotive diagnostics, servicing, mechanical
              repairs, and bodywork.
            </p>
          </div>

          <div className="md:col-span-3">
            <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Navigation
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-[#D6D3CD]">
              <li>
                <a href="#home" className="hover:text-[#D4AF37]">
                  Home
                </a>
              </li>
              <li>
                <a href="#about" className="hover:text-[#D4AF37]">
                  About Us
                </a>
              </li>
              <li>
                <a href="#services" className="hover:text-[#D4AF37]">
                  Our Services
                </a>
              </li>
              <li>
                <a href="#gallery" className="hover:text-[#D4AF37]">
                  Gallery
                </a>
              </li>
              <li>
                <a href="#contact" className="hover:text-[#D4AF37]">
                  Contact Us
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h4 className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Workshop &amp; Notices
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-[#D6D3CD]">
              <li>
                <button
                  type="button"
                  onClick={onOpenMapModal}
                  className="text-left hover:text-[#D4AF37] cursor-pointer"
                >
                  Directions Near Kambarage Nyere Barracks
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={onOpenPrivacyModal}
                  className="text-left hover:text-[#D4AF37] cursor-pointer"
                >
                  Customer Privacy Notice
                </button>
              </li>
              <li className="font-mono text-xs text-[#A8A29E]">
                Time Zone: {GARAGE_INFO.timezoneLabel}
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-[#A8A29E] sm:flex-row sm:items-center">
          <p>&copy; {year} {GARAGE_INFO.businessName}. All rights reserved.</p>
          <p>{GARAGE_INFO.shortLocation}</p>
        </div>
      </div>
    </footer>
  );
}
