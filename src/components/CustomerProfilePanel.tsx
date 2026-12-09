import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  normalizePhone,
  validateEmailAddress,
  validateFullName,
  validateHomeArea,
} from '../shared/validation';
import type { CustomerAccount } from './CustomerSignUpForm';

interface CustomerProfilePanelProps {
  token: string;
  customer: CustomerAccount;
  onProfileSaved: (updatedCustomer: CustomerAccount) => void;
}

interface ProfileFormFields {
  full_name: string;
  phone: string;
  email: string;
  address: string;
}

export function CustomerProfilePanel({
  token,
  customer,
  onProfileSaved,
}: CustomerProfilePanelProps) {
  const [fields, setFields] = useState<ProfileFormFields>({
    full_name: customer.fullName,
    phone: customer.phoneE164,
    email: customer.email,
    address: customer.homeArea ?? '',
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmedUpdateEat, setConfirmedUpdateEat] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Sync form when switching or reloading verified customer record
  useEffect(() => {
    setFields({
      full_name: customer.fullName,
      phone: customer.phoneE164,
      email: customer.email,
      address: customer.homeArea ?? '',
    });
    setTouched({});
    setServerFieldErrors({});
  }, [customer]);

  const phonePreview = useMemo(() => normalizePhone(fields.phone), [fields.phone]);

  const clientFieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};

    const nameRes = validateFullName(fields.full_name);
    if (!nameRes.valid && nameRes.error) errors.full_name = nameRes.error;

    if (!phonePreview.valid && phonePreview.error) errors.phone = phonePreview.error;

    const emailRes = validateEmailAddress(fields.email);
    if (!emailRes.valid && emailRes.error) errors.email = emailRes.error;

    const addressRes = validateHomeArea(fields.address);
    if (!addressRes.valid && addressRes.error) errors.address = addressRes.error;

    return errors;
  }, [fields, phonePreview]);

  const hasUnsavedChanges = useMemo(() => {
    const currentPhone = phonePreview.e164 || fields.phone.trim();
    const currentAddress = fields.address.trim() || null;
    return (
      fields.full_name.trim() !== customer.fullName ||
      currentPhone !== customer.phoneE164 ||
      fields.email.trim().toLowerCase() !== customer.email.toLowerCase() ||
      currentAddress !== (customer.homeArea ?? null)
    );
  }, [customer, fields, phonePreview]);

  const getFieldError = (name: keyof ProfileFormFields): string | undefined => {
    if (serverFieldErrors[name]) return serverFieldErrors[name];
    if (touched[name]) return clientFieldErrors[name];
    return undefined;
  };

  const handleFieldChange = (name: keyof ProfileFormFields, value: string) => {
    setFields((prev) => ({ ...prev, [name]: value }));
    setBannerError(null);
    setConfirmedUpdateEat(null);
    if (serverFieldErrors[name]) {
      setServerFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleDiscard = () => {
    setFields({
      full_name: customer.fullName,
      phone: customer.phoneE164,
      email: customer.email,
      address: customer.homeArea ?? '',
    });
    setTouched({});
    setServerFieldErrors({});
    setBannerError(null);
    setConfirmedUpdateEat(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setConfirmedUpdateEat(null);
    setServerFieldErrors({});

    setTouched({
      full_name: true,
      phone: true,
      email: true,
      address: true,
    });

    if (Object.keys(clientFieldErrors).length > 0) {
      setBannerError('Please correct the highlighted fields before saving your changes.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/customers/${customer.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: fields.full_name,
          phone: fields.phone,
          email: fields.email,
          address: fields.address,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setServerFieldErrors(data.fieldErrors);
        }
        setBannerError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to save profile updates. Please try again.',
        );
        return;
      }

      // Show "Profile Updated!" ONLY AFTER the server confirms database commit
      if (response.status === 200 && data?.customer) {
        onProfileSaved(data.customer);
        setConfirmedUpdateEat(
          data.customer.updatedAtEatDisplay || customer.createdAtEatDisplay,
        );
      }
    } catch {
      setBannerError(
        'Could not reach the Lunyo Garage server. Please check your connection and try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
      {/* Left Column: Read-Only System-Locked Account Details */}
      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-7">
          <div className="flex items-center gap-2.5 border-b border-white/10 pb-4">
            <Lock className="h-5 w-5 text-[#D4AF37]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                Locked Account Details
              </h3>
              <p className="text-xs text-[#A8A29E]">
                Managed by Lunyo Garage · View only
              </p>
            </div>
          </div>

          <dl className="mt-5 space-y-4 text-sm">
            <div className="flex items-center justify-between gap-4 rounded-md border border-white/10 bg-[#0B0B0E] px-4 py-3">
              <div>
                <dt className="text-xs font-medium text-[#A8A29E]">Customer ID Number</dt>
                <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#D4AF37]">
                  #{customer.id} · {customer.accountCode}
                </dd>
              </div>
              <Lock className="h-4 w-4 shrink-0 text-[#D4AF37]/70" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-white/10 bg-[#0B0B0E] px-4 py-3">
                <dt className="text-xs font-medium text-[#A8A29E]">Account Role</dt>
                <dd className="mt-1 flex items-center justify-between font-semibold text-[#F5F3EE] capitalize">
                  <span>{customer.role}</span>
                  <Lock className="h-3.5 w-3.5 text-[#D4AF37]/60" aria-hidden="true" />
                </dd>
              </div>

              <div className="rounded-md border border-white/10 bg-[#0B0B0E] px-4 py-3">
                <dt className="text-xs font-medium text-[#A8A29E]">Account Status</dt>
                <dd className="mt-1 flex items-center justify-between font-semibold text-emerald-400 capitalize">
                  <span>{customer.status}</span>
                  <Lock className="h-3.5 w-3.5 text-[#D4AF37]/60" aria-hidden="true" />
                </dd>
              </div>
            </div>

            <div className="space-y-3 border-t border-white/10 pt-4 text-xs">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                <div>
                  <dt className="text-[#A8A29E]">Account Registered (EAT)</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-[#D6D3CD]">
                    {customer.createdAtEatDisplay}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
                <div>
                  <dt className="text-[#A8A29E]">Last Profile Update (EAT)</dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-[#F5F3EE]">
                    {customer.updatedAtEatDisplay || customer.createdAtEatDisplay}
                  </dd>
                </div>
              </div>
            </div>
          </dl>

          <div className="mt-5 flex items-start gap-2.5 rounded-md border border-white/10 bg-[#09090B] p-3.5 text-xs text-[#A8A29E]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
            <p className="leading-relaxed">
              Your Customer ID, Role, and Status are locked on the server. Updates sent from this
              page are restricted strictly to your own account (#{customer.id}).
            </p>
          </div>
        </div>
      </div>

      {/* Right Column: Editable My Profile Form (FR-08) */}
      <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-8 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-2xl font-bold text-[#F5F3EE]">My Profile</h3>
              <p className="text-xs text-[#A8A29E]">
                View and update your personal contact details at Lunyo Garage
              </p>
            </div>
          </div>

          {hasUnsavedChanges && !saving && (
            <button
              type="button"
              onClick={handleDiscard}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium text-[#D6D3CD] transition-colors hover:border-[#D4AF37]/50 hover:text-[#D4AF37] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Discard Edits</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          {confirmedUpdateEat && (
            <div
              role="status"
              className="flex items-start gap-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200"
            >
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-emerald-300">Profile Updated!</p>
                <p className="mt-0.5 text-xs text-emerald-100/90">
                  Your changes are safely saved to the database. Recorded at{' '}
                  <span className="font-mono tabular-nums">{confirmedUpdateEat}</span>.
                </p>
              </div>
            </div>
          )}

          {bannerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{bannerError}</span>
            </div>
          )}

          {/* Full Name */}
          <div>
            <label
              htmlFor="profile-full-name"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Full Name <span className="text-[#D4AF37]">*</span>
            </label>
            <input
              id="profile-full-name"
              name="full_name"
              type="text"
              autoComplete="name"
              value={fields.full_name}
              onChange={(e) => handleFieldChange('full_name', e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, full_name: true }))}
              aria-invalid={Boolean(getFieldError('full_name'))}
              aria-describedby={getFieldError('full_name') ? 'profile-err-name' : undefined}
              className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                getFieldError('full_name')
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#D4AF37]'
              }`}
            />
            {getFieldError('full_name') && (
              <p
                id="profile-err-name"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{getFieldError('full_name')}</span>
              </p>
            )}
          </div>

          {/* Ugandan Phone Number & Email Address */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-phone"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Phone Number (Ugandan or International) <span className="text-[#D4AF37]">*</span>
              </label>
              <input
                id="profile-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0772123456 or +447700900123"
                value={fields.phone}
                onChange={(e) => handleFieldChange('phone', e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
                aria-invalid={Boolean(getFieldError('phone'))}
                aria-describedby="profile-hint-phone"
                className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 font-mono text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  getFieldError('phone')
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              {getFieldError('phone') ? (
                <p
                  id="profile-hint-phone"
                  role="alert"
                  className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{getFieldError('phone')}</span>
                </p>
              ) : phonePreview.valid && phonePreview.e164 ? (
                <p id="profile-hint-phone" className="mt-1.5 text-xs text-[#D4AF37]">
                  Saved format: <span className="font-mono tabular-nums">{phonePreview.e164}</span>
                </p>
              ) : (
                <p id="profile-hint-phone" className="mt-1.5 text-xs text-[#A8A29E]">
                  Accepts Ugandan (07XX / +256) and international (+...) phone numbers.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Email Address <span className="text-[#D4AF37]">*</span>
              </label>
              <input
                id="profile-email"
                name="email"
                type="email"
                autoComplete="email"
                value={fields.email}
                onChange={(e) => handleFieldChange('email', e.target.value)}
                onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                aria-invalid={Boolean(getFieldError('email'))}
                aria-describedby={getFieldError('email') ? 'profile-err-email' : undefined}
                className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  getFieldError('email')
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              {getFieldError('email') && (
                <p
                  id="profile-err-email"
                  role="alert"
                  className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{getFieldError('email')}</span>
                </p>
              )}
            </div>
          </div>

          {/* Home Area / Address */}
          <div>
            <label
              htmlFor="profile-address"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Home Area / Address <span className="text-[#A8A29E] lowercase">(optional)</span>
            </label>
            <input
              id="profile-address"
              name="address"
              type="text"
              autoComplete="street-address"
              placeholder="e.g. Lunyo, Entebbe"
              value={fields.address}
              onChange={(e) => handleFieldChange('address', e.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, address: true }))}
              aria-invalid={Boolean(getFieldError('address'))}
              aria-describedby={getFieldError('address') ? 'profile-err-address' : undefined}
              className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                getFieldError('address')
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#D4AF37]'
              }`}
            />
            {getFieldError('address') && (
              <p
                id="profile-err-address"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{getFieldError('address')}</span>
              </p>
            )}
          </div>

          <div className="border-t border-white/10 pt-5">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Saving Changes...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
