import { useEffect } from 'react';
import { ExternalLink, MapPin, ShieldCheck, X } from 'lucide-react';
import { GARAGE_INFO, GalleryItem } from '../data/garageData';
import { SafeImage } from './SafeImage';

interface GalleryLightboxProps {
  item: GalleryItem | null;
  onClose: () => void;
}

export function GalleryLightbox({ item, onClose }: GalleryLightboxProps) {
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl overflow-hidden rounded-lg border border-[#D4AF37]/30 bg-[#111115]"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-xs font-medium text-[#D4AF37]">{item.category}</p>
            <h3 className="text-base font-semibold text-[#F5F3EE]">{item.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image preview"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 text-[#D6D3CD] hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="aspect-[16/10] w-full bg-[#09090B]">
          <SafeImage
            src={item.image}
            alt={item.title}
            className="h-full w-full object-cover"
            fallbackTitle={item.title}
          />
        </div>

        <div className="px-5 py-4">
          <p className="text-sm leading-relaxed text-[#D6D3CD]">{item.caption}</p>
        </div>
      </div>
    </div>
  );
}

interface MapModalProps {
  open: boolean;
  onClose: () => void;
}

export function MapModal({ open, onClose }: MapModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const mapsQueryUrl = GARAGE_INFO.googleMapsHref;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-[#D4AF37]/30 bg-[#111115] p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="map-modal-title" className="font-display text-xl font-semibold text-[#F5F3EE]">
                {GARAGE_INFO.businessName} Location
              </h3>
              <p className="text-xs text-[#A8A29E]">{GARAGE_INFO.shortLocation}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location modal"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 text-[#D6D3CD] hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div className="rounded-md border border-white/10 bg-[#09090B] p-5">
            <p className="text-xs font-medium text-[#D4AF37]">Verified Location</p>
            <p className="mt-1.5 text-sm font-medium text-[#F5F3EE]">
              {GARAGE_INFO.verifiedLocation}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[#A8A29E]">
              Open Google Maps using the button below to view the area around Kambarage / Nyerere
              Barracks in Entebbe, or call{' '}
              <a
                href={GARAGE_INFO.phoneHref}
                className="font-mono text-[#D4AF37] underline underline-offset-2"
              >
                {GARAGE_INFO.phoneDisplay}
              </a>{' '}
              for directions.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <a
              href={mapsQueryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158]"
            >
              <span>Open in Google Maps</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-md border border-white/15 px-4 py-2.5 text-sm font-medium text-[#F5F3EE] hover:border-[#D4AF37] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrivacyModal({ open, onClose }: PrivacyModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg border border-[#D4AF37]/30 bg-[#111115] p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3
                id="privacy-modal-title"
                className="font-display text-xl font-semibold text-[#F5F3EE]"
              >
                Customer Privacy Notice
              </h3>
              <p className="text-xs text-[#A8A29E]">Entebbe Central Garage · Entebbe, Uganda</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy notice"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-white/15 text-[#D6D3CD] hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-3 text-sm leading-relaxed text-[#D6D3CD]">
          <p>
            When you submit a service inquiry on this website, we store only the contact details,
            vehicle information, and service notes you provide in our secure Entebbe Central Garage
            database so our workshop desk can review and respond to your request.
          </p>
          <p>
            If your connection is temporarily unavailable, a draft copy is kept on your device so
            you can send it via phone or WhatsApp, and you can clear saved drafts anytime from the
            Contact page.
          </p>
          <p className="text-xs text-[#A8A29E]">
            We do not sell or share customer phone numbers, emails, or vehicle details with
            unrelated third parties.
          </p>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
          >
            Understood
          </button>
        </div>
      </div>
    </div>
  );
}
