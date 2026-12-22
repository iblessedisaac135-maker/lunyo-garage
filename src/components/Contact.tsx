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
import { apiFetchJson, warmApiDatabase } from '../shared/apiFetch';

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

interface FieldErrors {
  fullName?: string;
  phone?: string;
  email?: string;
  serviceCategory?: string;
  notes?: string;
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
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [latestSubmission, setLatestSubmission] = useState<
    (ServiceInquiry & { syncedToDatabase?: boolean }) | null
  >(null);
  const [savedInquiries, setSavedInquiries] = useState<ServiceInquiry[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedService) {
      setServiceCategory(preselectedService);
      setFieldErrors((prev) => ({ ...prev, serviceCategory: undefined }));
    }
  }, [preselectedService]);

  useEffect(() => {
    warmApiDatabase();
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    const errors: FieldErrors = {};
    if (!fullName.trim()) {
      errors.fullName = 'Please enter your full name.';
    }
    if (!phone.trim()) {
      errors.phone = 'Please enter a telephone or WhatsApp number.';
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Please enter a valid email address or leave this field blank.';
    }
    if (!serviceCategory.trim()) {
      errors.serviceCategory = 'Please select the service you need.';
    }
    if (!notes.trim()) {
      errors.notes = 'Please briefly describe the issue or service request.';
    }

    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setFormError('Please review the highlighted fields before sending your inquiry.');
      return;
    }

    setSubmitting(true);
    let savedInquiry: ServiceInquiry | null = null;
    let syncedToDatabase = false;

    try {
      const result = await apiFetchJson<{
        inquiry?: ServiceInquiry;
        fieldErrors?: Record<string, string>;
        error?: string;
      }>('/api/inquiries', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          vehicle_details: vehicleDetails.trim(),
          service_category: serviceCategory,
          preferred_date: preferredDate,
          preferred_time: preferredTime,
          notes: notes.trim(),
        }),
      });

      const data = result.data;

      if (result.status === 400) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setFieldErrors({
            fullName:
              typeof data.fieldErrors.fullName === 'string'
                ? data.fieldErrors.fullName
                : undefined,
            phone:
              typeof data.fieldErrors.phone === 'string' ? data.fieldErrors.phone : undefined,
            email:
              typeof data.fieldErrors.email === 'string' ? data.fieldErrors.email : undefined,
            serviceCategory:
              typeof data.fieldErrors.serviceCategory === 'string'
                ? data.fieldErrors.serviceCategory
                : undefined,
            notes:
              typeof data.fieldErrors.notes === 'string' ? data.fieldErrors.notes : undefined,
          });
        }
        setFormError(
          result.errorMessage ||
            'Please review the highlighted fields before sending your inquiry.',
        );
        return;
      }

      if (result.ok && data?.inquiry) {
        savedInquiry = data.inquiry;
        syncedToDatabase = true;
      }
    } finally {
      setSubmitting(false);
    }

    if (!savedInquiry) {
      const referenceId = `LG-${Math.floor(1000 + Math.random() * 9000)}`;
      savedInquiry = {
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
    }

    const updated = [savedInquiry, ...savedInquiries].slice(0, 10);
    setSavedInquiries(updated);
    setLatestSubmission({ ...savedInquiry, syncedToDatabase });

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
    setFieldErrors({});
  };

  const buildWhatsAppSummaryUrl = (item: ServiceInquiry) => {
    const text = [
      `Hello Entebbe Central Garage (${item.referenceId}),`,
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
    const text = `Entebbe Central Garage Inquiry ${item.referenceId} | ${item.fullName} (${item.phone}) | Vehicle: ${item.vehicleDetails} | Service: ${item.serviceCategory} | Slot: ${item.preferredDate} ${item.preferredTime} | Notes: ${item.notes}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.referenceId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard unsupported
    }
  };

  const handleClearSavedDrafts = () => {
    setSavedInquiries([]);
    setShowHistory(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  };

  return (
    <section id="contact" className="border-t border-white/10 bg-[#09090B] py-20 lg:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="max-w-2xl">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-px w-8 bg-[#D4AF37]/75" />
            <p className="text-xs font-medium tracking-wide text-[#D4AF37] sm:text-sm">
              Contact Us
            </p>
          </div>
          <h2
            className="mt-3 font-display text-3xl font-bold tracking-tight text-[#F5F3EE] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            Reach Entebbe Central Garage or Request a Service Slot
          </h2>
          <p className="mt-4 text-base leading-relaxed text-[#A8A29E]">
            Call or message our workshop desk directly, view our location in Entebbe, or submit a
            service inquiry below.
          </p>
        </div>

        {/* High-Visibility Location Banner */}
        <div className="mt-10 flex flex-col justify-between gap-5 rounded-lg border border-[#D4AF37]/30 bg-gradient-to-r from-[#16140E] via-[#111115] to-[#111115] p-6 sm:flex-row sm:items-center sm:p-7">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-[#D4AF37]">Workshop Location</p>
              <p className="mt-1 text-base font-semibold text-[#F5F3EE]">
                {GARAGE_INFO.verifiedLocation}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href={GARAGE_INFO.googleMapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158]"
            >
              <span>Open Google Maps</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={onOpenMapModal}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-white/15 px-4 py-2.5 text-sm font-medium text-[#F5F3EE] whitespace-nowrap transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
            >
              Directions Info
            </button>
          </div>
        </div>

        {/* 2-Column Layout */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column: Direct Contact Channels */}
          <div className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#111115] p-7 sm:p-8 lg:col-span-5">
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#F5F3EE]">
                Direct Contact Channels
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A8A29E]">
                Connect straight with {GARAGE_INFO.businessName} using any verified channel below.
              </p>

              <div className="mt-7 space-y-4">
                <a
                  href={GARAGE_INFO.phoneHref}
                  className="group flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#0B0B0E] p-4 transition-colors hover:border-[#D4AF37]/60"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                      <Phone className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#D4AF37]">Telephone</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#F5F3EE] group-hover:text-[#D4AF37]">
                        {GARAGE_INFO.phoneDisplay}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#D4AF37] whitespace-nowrap">
                    Call Now
                  </span>
                </a>

                <a
                  href={GARAGE_INFO.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#0B0B0E] p-4 transition-colors hover:border-[#D4AF37]/60"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                      <MessageCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#D4AF37]">WhatsApp</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#F5F3EE] group-hover:text-[#D4AF37]">
                        {GARAGE_INFO.whatsappDisplay}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#D4AF37] whitespace-nowrap">
                    Chat
                  </span>
                </a>

                <a
                  href={GARAGE_INFO.emailHref}
                  className="group flex items-center justify-between gap-4 rounded-lg border border-white/10 bg-[#0B0B0E] p-4 transition-colors hover:border-[#D4AF37]/60"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
                      <Mail className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#D4AF37]">Email</p>
                      <p className="mt-0.5 truncate text-sm font-medium text-[#F5F3EE] group-hover:text-[#D4AF37]">
                        {GARAGE_INFO.emailDisplay}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#D4AF37] whitespace-nowrap shrink-0">
                    Email
                  </span>
                </a>

                <div className="flex items-start gap-3.5 rounded-lg border border-white/10 bg-[#0B0B0E] p-4">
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
            <div className="mt-7 grid grid-cols-1 gap-3 border-t border-white/10 pt-6 sm:grid-cols-2">
              <a
                href={GARAGE_INFO.phoneHref}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <Phone className="h-4 w-4" aria-hidden="true" />
                <span>Call Telephone</span>
              </a>
              <a
                href={GARAGE_INFO.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/50 bg-transparent px-4 py-2.5 text-sm font-semibold text-[#D4AF37] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#D4AF37] hover:text-[#09090B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>WhatsApp Chat</span>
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
                      <span className="max-w-[115px] truncate">{social.handle}</span>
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#D4AF37]">
                    Recent Inquiries Saved on This Device
                  </p>
                  <button
                    type="button"
                    onClick={handleClearSavedDrafts}
                    className="text-xs font-medium text-[#A8A29E] underline underline-offset-4 transition-colors hover:text-rose-300 cursor-pointer"
                  >
                    Clear saved drafts
                  </button>
                </div>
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

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6">
              {/* Group 1: Customer Details */}
              <div className="space-y-4">
                <p className="font-mono text-xs font-medium text-[#D4AF37]">
                  01. Customer Contact Details
                </p>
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
                      onChange={(e) => {
                        setFullName(e.target.value);
                        if (fieldErrors.fullName) {
                          setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                        }
                      }}
                      placeholder="e.g. Samuel Kato"
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      className={`min-h-[44px] w-full rounded-md border bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:outline-none ${
                        fieldErrors.fullName
                          ? 'border-red-400/70 focus:border-red-400'
                          : 'border-white/15 focus:border-[#D4AF37]'
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p className="mt-1.5 text-xs text-red-300">{fieldErrors.fullName}</p>
                    )}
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
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (fieldErrors.phone) {
                          setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                        }
                      }}
                      placeholder="+256 7XX XXX XXX"
                      aria-invalid={Boolean(fieldErrors.phone)}
                      className={`min-h-[44px] w-full rounded-md border bg-[#09090B] px-3.5 py-2.5 font-mono text-sm text-[#F5F3EE] placeholder:font-sans placeholder:text-[#78716C] focus:outline-none ${
                        fieldErrors.phone
                          ? 'border-red-400/70 focus:border-red-400'
                          : 'border-white/15 focus:border-[#D4AF37]'
                      }`}
                    />
                    {fieldErrors.phone && (
                      <p className="mt-1.5 text-xs text-red-300">{fieldErrors.phone}</p>
                    )}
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
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                      placeholder="you@example.com"
                      aria-invalid={Boolean(fieldErrors.email)}
                      className={`min-h-[44px] w-full rounded-md border bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:outline-none ${
                        fieldErrors.email
                          ? 'border-red-400/70 focus:border-red-400'
                          : 'border-white/15 focus:border-[#D4AF37]'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p className="mt-1.5 text-xs text-red-300">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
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
                </div>
              </div>

              {/* Group 2: Service & Preferred Schedule */}
              <div className="space-y-4 border-t border-white/10 pt-6">
                <p className="font-mono text-xs font-medium text-[#D4AF37]">
                  02. Service &amp; Preferred Timing
                </p>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                  <div className="sm:col-span-1">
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
                      onChange={(e) => {
                        setServiceCategory(e.target.value);
                        if (fieldErrors.serviceCategory) {
                          setFieldErrors((prev) => ({ ...prev, serviceCategory: undefined }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.serviceCategory)}
                      className={`min-h-[44px] w-full rounded-md border bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] focus:outline-none ${
                        fieldErrors.serviceCategory
                          ? 'border-red-400/70 focus:border-red-400'
                          : 'border-white/15 focus:border-[#D4AF37]'
                      }`}
                    >
                      <option value="">Select service</option>
                      {SERVICES_LIST.map((srv) => (
                        <option key={srv.id} value={srv.title}>
                          {srv.title}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.serviceCategory && (
                      <p className="mt-1.5 text-xs text-red-300">{fieldErrors.serviceCategory}</p>
                    )}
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
                    onChange={(e) => {
                      setNotes(e.target.value);
                      if (fieldErrors.notes) {
                        setFieldErrors((prev) => ({ ...prev, notes: undefined }));
                      }
                    }}
                    placeholder="Describe symptoms, warning lights, or routine maintenance needed..."
                    aria-invalid={Boolean(fieldErrors.notes)}
                    className={`w-full rounded-md border bg-[#09090B] px-3.5 py-2.5 text-sm text-[#F5F3EE] placeholder:text-[#78716C] focus:outline-none ${
                      fieldErrors.notes
                        ? 'border-red-400/70 focus:border-red-400'
                        : 'border-white/15 focus:border-[#D4AF37]'
                    }`}
                  />
                  {fieldErrors.notes && (
                    <p className="mt-1.5 text-xs text-red-300">{fieldErrors.notes}</p>
                  )}
                </div>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-md border border-red-400/40 bg-red-950/40 px-4 py-3 text-sm text-red-200"
                >
                  {formError}
                </p>
              )}

              <div className="flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] whitespace-nowrap transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? 'Sending Inquiry...' : 'Submit Service Inquiry'}</span>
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

            {/* Honest Confirmation Panel */}
            {latestSubmission && (
              <div
                role="status"
                aria-live="polite"
                className="mt-6 rounded-md border border-[#D4AF37]/40 bg-[#16140E] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#F5F3EE]">
                    {latestSubmission.syncedToDatabase
                      ? 'Inquiry Received at Workshop Desk · '
                      : 'Inquiry Draft Saved Locally · '}
                    <span className="font-mono tabular-nums text-[#D4AF37]">
                      {latestSubmission.referenceId}
                    </span>
                  </p>
                  <span className="font-mono text-xs tabular-nums text-[#A8A29E]">
                    {latestSubmission.submittedAtEAT}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#D6D3CD]">
                  {latestSubmission.syncedToDatabase
                    ? 'Your inquiry has been saved to our Entebbe Central Garage desk system. You can also send a WhatsApp copy or call us directly using your reference number above.'
                    : 'Our online booking server is temporarily unreachable, so your inquiry draft was saved safely on this device. Send the summary via WhatsApp or call our workshop desk directly.'}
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
