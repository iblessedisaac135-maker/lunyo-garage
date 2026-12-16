import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { PageLink, useNavigation } from '../context/NavigationContext';
import { GARAGE_INFO } from '../data/garageData';
import { apiFetchJson, warmApiDatabase } from '../shared/apiFetch';
import { normalizePhone, validateEmailAddress } from '../shared/validation';

export function ForgotPasswordPage() {
  const { navigate } = useNavigation();

  const [identifier, setIdentifier] = useState('');
  const [touched, setTouched] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    warmApiDatabase();
  }, []);

  const trimmedIdentifier = identifier.trim();
  const isEmailInput = trimmedIdentifier.includes('@');

  const phonePreview = useMemo(() => {
    if (!trimmedIdentifier || isEmailInput) return null;
    return normalizePhone(trimmedIdentifier);
  }, [trimmedIdentifier, isEmailInput]);

  const clientValidationError = useMemo(() => {
    if (!trimmedIdentifier) {
      return 'Enter your registered email address or Ugandan phone number.';
    }
    if (isEmailInput) {
      const check = validateEmailAddress(trimmedIdentifier);
      return check.valid ? undefined : check.error || 'Enter a valid email address.';
    }
    const phoneCheck = normalizePhone(trimmedIdentifier);
    return phoneCheck.valid
      ? undefined
      : phoneCheck.error ||
          'Enter a valid Ugandan phone number (e.g. 0772123456 or +256772123456).';
  }, [isEmailInput, trimmedIdentifier]);

  const displayedError = fieldError || (touched ? clientValidationError : undefined);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setFieldError(undefined);
    setBannerError(null);
    setSubmittedMessage(null);

    if (clientValidationError) {
      setFieldError(clientValidationError);
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiFetchJson<{
        message?: string;
        fieldErrors?: Record<string, string>;
        error?: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 15_000,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          identifier: trimmedIdentifier,
        }),
      });

      const data = result.data;

      if (!result.ok) {
        if (typeof data?.fieldErrors?.identifier === 'string') {
          setFieldError(data.fieldErrors.identifier);
        }
        setBannerError(
          result.errorMessage || 'Unable to process your password reset request right now.',
        );
        return;
      }

      setSubmittedMessage(
        typeof data?.message === 'string'
          ? data.message
          : 'If an account matches those details, we have sent password reset instructions.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Entebbe Central Garage · Account Recovery"
        title="Forgot Password"
        description="Request a secure, single-use password reset link or code using your registered email address or Ugandan phone number."
        currentPageLabel="Forgot Password"
      />

      <section className="bg-[#09090B] py-14 lg:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* Left Security Guarantees */}
            <div className="space-y-6 lg:col-span-5">
              <div className="rounded-lg border border-white/10 bg-[#121216] p-6 sm:p-7">
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  FR-09 Recovery Protection
                </p>
                <h2 className="font-display mt-2 text-2xl font-bold text-[#F5F3EE]">
                  Safe Password Recovery
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">
                  Every password reset request at Entebbe Central Garage is rate-limited,
                  time-bound in East
                  Africa Time (EAT), and logged without exposing customer account existence.
                </p>

                <ul className="mt-6 space-y-5 border-t border-white/10 pt-6 text-sm">
                  <li className="flex items-start gap-3">
                    <ShieldCheck
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">Privacy-Safe Response</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        We never confirm or deny to visitors whether an email or Ugandan phone
                        number belongs to an active customer.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <Clock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">
                        15-Minute Single-Use Reset Window
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Reset links and codes automatically expire after 15 minutes (EAT) and are
                        permanently cancelled once used.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <Lock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">
                        Spam &amp; Brute-Force Limit
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Up to 3 password reset requests are allowed within any 15-minute window to
                        protect customer accounts.
                      </p>
                    </div>
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border border-white/10 bg-[#121216] p-6">
                <div className="flex items-start gap-3">
                  <MapPin
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                    aria-hidden="true"
                  />
                  <div className="text-xs leading-relaxed text-[#A8A29E]">
                    <p className="text-sm font-semibold text-[#F5F3EE]">
                      Entebbe Central Garage Support
                    </p>
                    <p className="mt-1">{GARAGE_INFO.verifiedLocation}</p>
                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 font-mono">
                      <a
                        href={GARAGE_INFO.phoneHref}
                        className="inline-flex items-center gap-1.5 text-[#D4AF37] hover:underline"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{GARAGE_INFO.phoneDisplay}</span>
                      </a>
                      <a
                        href={GARAGE_INFO.whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#D4AF37] hover:underline"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>WhatsApp</span>
                      </a>
                      <a
                        href={GARAGE_INFO.emailHref}
                        className="inline-flex items-center gap-1.5 font-sans text-[#D4AF37] hover:underline"
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{GARAGE_INFO.emailDisplay}</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Reset Request Card */}
            <div className="lg:col-span-7">
              <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-8">
                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#F5F3EE]">
                      Reset Your Password
                    </h2>
                    <p className="mt-1.5 text-sm text-[#A8A29E]">
                      Enter your registered email address or Ugandan phone number (such as{' '}
                      <span className="font-mono text-[#D6D3CD]">0772123456</span> or{' '}
                      <span className="font-mono text-[#D6D3CD]">+256772123456</span>).
                    </p>
                  </div>

                  {submittedMessage && (
                    <div
                      role="status"
                      className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-100"
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-semibold text-emerald-300">{submittedMessage}</p>
                          <p className="mt-1 text-xs leading-relaxed text-emerald-100/85">
                            Your one-time reset link or code expires after 15 minutes (Uganda EAT).
                            Once you have your code, continue to the Set New Password page.
                          </p>
                          <button
                            type="button"
                            onClick={() => navigate('/reset-password')}
                            className="mt-3 inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[#D4AF37]/50 bg-[#09090B] px-3.5 py-1.5 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#09090B] cursor-pointer"
                          >
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Enter Reset Code</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {bannerError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-rose-400"
                        aria-hidden="true"
                      />
                      <span>{bannerError}</span>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="forgot-identifier"
                      className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
                    >
                      Email Address or Ugandan Phone Number <span className="text-[#D4AF37]">*</span>
                    </label>
                    <input
                      id="forgot-identifier"
                      name="identifier"
                      type="text"
                      autoComplete="username"
                      placeholder="name@example.com or 0772123456"
                      value={identifier}
                      onChange={(e) => {
                        setIdentifier(e.target.value);
                        setFieldError(undefined);
                        setBannerError(null);
                      }}
                      onBlur={() => setTouched(true)}
                      aria-invalid={Boolean(displayedError)}
                      aria-describedby="forgot-identifier-hint"
                      className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                        displayedError
                          ? 'border-rose-500 focus:border-rose-400'
                          : 'border-white/15 focus:border-[#D4AF37]'
                      }`}
                    />

                    {displayedError ? (
                      <p
                        id="forgot-identifier-hint"
                        role="alert"
                        className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                      >
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{displayedError}</span>
                      </p>
                    ) : phonePreview && phonePreview.valid && phonePreview.e164 ? (
                      <p id="forgot-identifier-hint" className="mt-1.5 text-xs text-[#D4AF37]">
                        Recognized Ugandan / International number:{' '}
                        <span className="font-mono tabular-nums">{phonePreview.e164}</span>
                      </p>
                    ) : (
                      <p id="forgot-identifier-hint" className="mt-1.5 text-xs text-[#A8A29E]">
                        Both <span className="font-mono">07XXXXXXXX</span> and{' '}
                        <span className="font-mono">+2567XXXXXXXX</span> are matched to the same
                        account.
                      </p>
                    )}
                  </div>

                  <div className="border-t border-white/10 pt-5">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          <span>Sending Reset Instructions...</span>
                        </>
                      ) : (
                        <>
                          <Send className="h-4 w-4" aria-hidden="true" />
                          <span>Send Reset Instructions</span>
                        </>
                      )}
                    </button>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#D6D3CD]">
                      <PageLink
                        to="/login"
                        className="inline-flex items-center gap-1.5 font-medium text-[#D6D3CD] hover:text-[#D4AF37]"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Back to Sign In</span>
                      </PageLink>

                      <PageLink
                        to="/reset-password"
                        className="font-semibold text-[#D4AF37] underline-offset-4 hover:underline"
                      >
                        Already have a reset code? Set new password
                      </PageLink>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
