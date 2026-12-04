import { FormEvent, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { GARAGE_INFO, SERVICES_LIST, SOCIAL_LINKS, ServiceInquiry } from '../data/garageData';

interface ContactProps {
  preselectedService: string;
  onOpenMapModal: () => void;
  onOpenPrivacyModal: () => void;
}

const STORAGE_KEY = 'lunyo_garage_inquiries_v1';

function formatNowEAT(): string {
  try {
    return (
      new Intl.DateTimeFormat('en-UG', {
        timeZone: 'Africa/Kampala',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date()) + ' EAT'
    );
  } catch {
    return new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC+3';
  }
}

export function Contact({
  preselectedService,
  onOpenMapModal,
  onOpenPrivacyModal,
}: ContactProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [vehicleDetails, setVehicleDetails] = useState('');
  const [serviceCategory, setServiceCategory] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [latestSubmission, setLatestSubmission] = useState<ServiceInquiry | null>(null);
  const [savedInquiries, setSavedInquiries] = useState<ServiceInquiry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedService) {
      setServiceCategory(preselectedService);
    }
  }, [preselectedService]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ServiceInquiry[];
        if (Array.isArray(parsed)) {
          setSavedInquiries(parsed);
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!fullName.trim() || !phone.trim() || !serviceCategory.trim() || !notes.trim()) {
      setFormError('Please fill in your name, phone number, service needed, and issue details.');
      return;
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address or leave the email field blank.');
      return;
    }

    const referenceId = `LG-${Math.floor(1000 + Math.random() * 9000)}`;
    const inquiry: ServiceInquiry = {
      referenceId,
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      vehicleDetails: vehicleDetails.trim() || 'Not specified',
      serviceCategory,
      preferredDate: preferredDate || 'Flexible',
      preferredTime: preferredTime ? `${preferredTime} EAT` : 'Flexible',
      notes: notes.trim(),
      submittedAtEAT: formatNowEAT(),
    };

    const updated = [inquiry, ...savedInquiries].slice(0, 10);
    setSavedInquiries(updated);
    setLatestSubmission(inquiry);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }

    setFullName('');
    setPhone('');
    setEmail('');
    setVehicleDetails('');
    setPreferredDate('');
    setPreferredTime('');
    setNotes('');
  };

  const buildWhatsAppSummaryUrl = (item: ServiceInquiry) => {
    const text = [
      `Hello Lunyo Garage (${item.referenceId}),`,
      `Name: ${item.fullName}`,
      `Phone: ${item.phone}`,
      `Vehicle: ${item.vehicleDetails}`,
      `Service: ${item.serviceCategory}`,
      `Preferred Slot: ${item.preferredDate} · ${item.preferredTime}`,
      `Details: ${item.notes}`,
    ].join('\n');
    return `${GARAGE_INFO.whatsappHref}?text=${encodeURIComponent(text)}`;
  };

  const handleCopySummary = async (item: ServiceInquiry) => {
    const text = `Lunyo Garage Inquiry ${item.referenceId} | ${item.fullName} (${item.phone}) | Vehicle: ${item.vehicleDetails} | Service: ${item.serviceCategory} | Slot: ${item.preferredDate} ${item.preferredTime} | Notes: ${item.notes}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.referenceId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard unsupported
    }
  };

  return (
    <section id="contact" className="border-t border-white/10 bg-[#09090B] py-20 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
            Contact Us
          </p>
          <h2
            className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Reach Lunyo Garage or Request a Service Slot
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#A8A29E]">
            Contact our Entebbe workshop directly by phone, WhatsApp, or email, or prepare a
            service inquiry below before visiting us.
          </p>
        </div>

        {/* 2-Column Layout */}
        <div className="mt-12 grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Left Column: Direct Contact Channels */}
          <div className="flex flex-col justify-between rounded-lg border border-[#D4AF37]/25 bg-[#111115] p-7 sm:p-8 lg:col-span-5">
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                Direct Contact Channels
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A8A29E]">
                Reach {GARAGE_INFO.businessName} directly by telephone, WhatsApp, or email, or
                open directions to our workshop in Entebbe.
              </p>

              <div className="mt-8 space-y-6 border-t border-white/10 pt-6">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                    <MapPin className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#D4AF37]">Location</p>
                    <p className="mt-1 text-sm font-medium text-[#F5F3EE]">
                      {GARAGE_INFO.verifiedLocation}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <a
                        href={GARAGE_INFO.googleMapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4AF37] underline underline-offset-4 hover:text-[#E5C158]"
                      >
                        <span>Open Google Maps</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <button
                        type="button"
                        onClick={onOpenMapModal}
                        className="text-xs font-medium text-[#A8A29E] underline underline-offset-4 hover:text-[#D4AF37] cursor-pointer"
                      >
                        Directions Summary
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                    <Phone className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#D4AF37]">Telephone</p>
                    <a
                      href={GARAGE_INFO.phoneHref}
                      className="mt-1 block font-mono text-sm tabular-nums text-[#F5F3EE] hover:text-[#D4AF37]"
                    >
                      {GARAGE_INFO.phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                    <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#D4AF37]">WhatsApp</p>
                    <a
                      href={GARAGE_INFO.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 block font-mono text-sm tabular-nums text-[#F5F3EE] hover:text-[#D4AF37]"
                    >
                      {GARAGE_INFO.whatsappDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                    <Mail className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#D4AF37]">Email</p>
                    <a
                      href={GARAGE_INFO.emailHref}
                      className="mt-1 block break-all text-sm text-[#F5F3EE] hover:text-[#D4AF37]"
                    >
                      {GARAGE_INFO.emailDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                    <Clock className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#D4AF37]">
                      Hours ({GARAGE_INFO.timezoneLabel}) · {GARAGE_INFO.confirmationNote}
                    </p>
                    <p className="mt-1 font-mono text-sm tabular-nums text-[#F5F3EE]">
                      {GARAGE_INFO.openingHours}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Customer Contact Action Buttons */}
            <div className="mt-8 grid grid-cols-1 gap-3 border-t border-white/10 pt-6 sm:grid-cols-2">
              <a
                href={GARAGE_INFO.phoneHref}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-colors hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>Call Telephone</span>
              </a>
              <a
                href={GARAGE_INFO.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/50 bg-transparent px-4 py-2.5 text-sm font-semibold text-[#D4AF37] whitespace-nowrap transition-colors hover:bg-[#D4AF37] hover:text-[#09090B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>WhatsApp Chat</span>
              </a>
              <a
                href={GARAGE_INFO.emailHref}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-white/15 px-4 py-2.5 text-sm font-medium text-[#F5F3EE] whitespace-nowrap transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
              >
                <Mail className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Send Email</span>
              </a>
              <a
                href={GARAGE_INFO.googleMapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-white/15 px-4 py-2.5 text-sm font-medium text-[#F5F3EE] whitespace-nowrap transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37]"
              >
                <MapPin className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                <span>Google Maps</span>
              </a>
            </div>

            {/* Social Media Channels */}
            <div className="mt-7 border-t border-white/10 pt-6">
              <p className="text-xs font-medium text-[#D4AF37]">
                Social Media Channels · {GARAGE_INFO.confirmationNote}
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SOCIAL_LINKS.map((social) => (
                  <a
                    key={social.id}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[40px] items-center justify-between rounded-md border border-white/10 bg-[#09090B] px-3.5 py-2 text-xs text-[#D6D3CD] transition-colors hover:border-[#D4AF37]/50 hover:text-[#F5F3EE]"
                  >
                    <span className="font-medium">{social.label}</span>
                    <span className="inline-flex items-center gap-1 text-[#A8A29E]">
                      <span className="truncate max-w-[115px]">{social.handle}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Service & Contact Inquiry Form */}
          <div className="rounded-lg border border-white/10 bg-[#111115] p-7 sm:p-8 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                  Prepare a Service Inquiry
                </h3>
                <p className="mt-1 text-xs text-[#A8A29E]">
                  Preferred appointment times use East Africa Time ({GARAGE_INFO.timezoneLabel}).
                </p>
              </div>
              {savedInquiries.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHistory((prev) => !prev)}
                  className="min-h-[40px] rounded-md border border-white/15 px-3 py-1.5 font-mono text-xs tabular-nums text-[#D4AF37] transition-colors hover:border-[#D4AF37] cursor-pointer"
                >
                  {showHistory
                    ? 'Hide Saved Inquiries'
                    : `Saved Inquiries (${savedInquiries.length})`}
                </button>
              )}
            </div>

            {showHistory && savedInquiries.length > 0 && (
              <div className="mt-5 space-y-3 rounded-md border border-[#D4AF37]/25 bg-[#09090B] p-4">
                <p className="text-xs font-medium text-[#D4AF37]">
                  Saved Locally on This Device (Pending Live Server Sync)
                </p>
                <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                  {savedInquiries.map((item) => (
                    <div
                      key={item.referenceId}
                      className="flex flex-col justify-between gap-2 border-b border-white/10 pb-2.5 last:border-b-0 last:pb-0 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#F5F3EE]">
                          <span className="font-mono tabular-nums text-[#D4AF37]">
                            {item.referenceId}
                          </span>{' '}
                          · {item.serviceCategory}
                        </p>
                        <p className="mt-0.5 text-xs text-[#A8A29E]">
                          {item.vehicleDetails} · {item.preferredDate} ({item.submittedAtEAT})
                        </p>
                      </div>
                      <a
                        href={buildWhatsAppSummaryUrl(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#D4AF37] whitespace-nowrap hover:underline"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Send via WhatsApp</span>
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Full Name <span className="text-[#D4AF37]">*</span>
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Samuel Kato"
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-phone"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Phone Number <span className="text-[#D4AF37]">*</span>
                  </label>
                  <input
                    id="contact-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 7XX XXX XXX"
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 font-mono text-sm text-[#F5F3EE] placeholder:font-sans placeholder:text-[#78716C] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-email"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Email Address (Optional)
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-service"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Service Needed <span className="text-[#D4AF37]">*</span>
                  </label>
                  <select
                    id="contact-service"
                    required
                    value={serviceCategory}
                    onChange={(e) => setServiceCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  >
                    <option value="">Select a service category</option>
                    {SERVICES_LIST.map((srv) => (
                      <option key={srv.id} value={srv.title}>
                        {srv.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <div className="sm:col-span-1">
                  <label
                    htmlFor="contact-vehicle"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Vehicle Make &amp; Model
                  </label>
                  <input
                    id="contact-vehicle"
                    type="text"
                    value={vehicleDetails}
                    onChange={(e) => setVehicleDetails(e.target.value)}
                    placeholder="e.g. Toyota Prado 2018"
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-date"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Preferred Date
                  </label>
                  <input
                    id="contact-date"
                    type="date"
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-time"
                    className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                  >
                    Preferred Time (EAT)
                  </label>
                  <input
                    id="contact-time"
                    type="time"
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    className="min-h-[44px] w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="contact-notes"
                  className="mb-1.5 block text-xs font-semibold tracking-wide text-[#D6D3CD]"
                >
                  Issue Description or Request <span className="text-[#D4AF37]">*</span>
                </label>
                <textarea
                  id="contact-notes"
                  rows={4}
                  required
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe symptoms, warning lights, or routine maintenance needed..."
                  className="w-full rounded-md border border-white/15 bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-md border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
                >
                  {formError}
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-colors hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Prepare &amp; Save Inquiry</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenPrivacyModal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-[#A8A29E] underline underline-offset-4 hover:text-[#D4AF37] cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>View Privacy Notice</span>
                </button>
              </div>
            </form>

            {/* Honest Local Confirmation Panel */}
            {latestSubmission && (
              <div
                role="status"
                aria-live="polite"
                className="mt-6 rounded-md border border-[#D4AF37]/40 bg-[#16140E] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#F5F3EE]">
                    Inquiry Draft Saved Locally ·{' '}
                    <span className="font-mono tabular-nums text-[#D4AF37]">
                      {latestSubmission.referenceId}
                    </span>
                  </p>
                  <span className="font-mono text-xs tabular-nums text-[#A8A29E]">
                    {latestSubmission.submittedAtEAT}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#D6D3CD]">
                  Your inquiry details are saved on this device. Send the summary directly via
                  WhatsApp or call our workshop desk to confirm your booking while live online
                  server syncing is being finalized.
                </p>

                <div className="mt-4 flex flex-wrap gap-3">
                  <a
                    href={buildWhatsAppSummaryUrl(latestSubmission)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158]"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Send Summary on WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleCopySummary(latestSubmission)}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-white/15 px-4 py-2 text-xs font-medium text-[#F5F3EE] hover:border-[#D4AF37] cursor-pointer"
                  >
                    {copiedId === latestSubmission.referenceId ? (
                      <>
                        <Check className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                        <span>Copied Summary</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                        <span>Copy Summary</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
