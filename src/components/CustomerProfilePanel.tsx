import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Lock,
  MailCheck,
  RotateCcw,
  Save,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  normalizePhone,
  validateEmailAddress,
  validateFullName,
  validateHomeArea,
} from '../shared/validation';
import type { CustomerAccount } from './CustomerSignUpForm';

export interface PendingEmailChangeInfo {
  pendingEmail: string;
  requestedAtEatDisplay: string;
  expiresAtMs: number;
}

interface CustomerProfilePanelProps {
  token: string;
  customer: CustomerAccount;
  emailVerificationConfigured?: boolean;
  pendingEmailChange?: PendingEmailChangeInfo | null;
  onProfileSaved: (updatedCustomer: CustomerAccount) => void;
  onEmailChangeUpdated?: () => void | Promise<void>;
  onUnsavedStateChange?: (hasUnsaved: boolean) => void;
}

interface ProfileFormFields {
  full_name: string;
  phone: string;
  address: string;
}

export function CustomerProfilePanel({
  token,
  customer,
  emailVerificationConfigured = false,
  pendingEmailChange = null,
  onProfileSaved,
  onEmailChangeUpdated,
  onUnsavedStateChange,
}: CustomerProfilePanelProps) {
  // Editable personal profile details (FR-08)
  const [fields, setFields] = useState<ProfileFormFields>({
    full_name: customer.fullName,
    phone: customer.phoneE164,
    address: customer.homeArea ?? '',
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [confirmedUpdateEat, setConfirmedUpdateEat] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  // Separate verified email-change workflow state (never mutates login identity directly)
  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [emailTouched, setEmailTouched] = useState<{ new_email?: boolean; current_password?: boolean }>({});
  const [emailServerErrors, setEmailServerErrors] = useState<Record<string, string>>({});
  const [emailBannerError, setEmailBannerError] = useState<string | null>(null);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [emailSubmitting, setEmailSubmitting] = useState(false);

  // Sync form when customer record loads or changes from server
  useEffect(() => {
    setFields({
      full_name: customer.fullName,
      phone: customer.phoneE164,
      address: customer.homeArea ?? '',
    });
    setTouched({});
    setServerFieldErrors({});
    setConfirmDiscardOpen(false);
  }, [customer]);

  const phonePreview = useMemo(() => normalizePhone(fields.phone), [fields.phone]);

  const clientFieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};

    const nameRes = validateFullName(fields.full_name);
    if (!nameRes.valid && nameRes.error) errors.full_name = nameRes.error;

    if (!phonePreview.valid && phonePreview.error) errors.phone = phonePreview.error;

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
      currentAddress !== (customer.homeArea ?? null)
    );
  }, [customer, fields, phonePreview]);

  useEffect(() => {
    onUnsavedStateChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onUnsavedStateChange]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const getFieldError = (name: keyof ProfileFormFields): string | undefined => {
    if (serverFieldErrors[name]) return serverFieldErrors[name];
    if (touched[name]) return clientFieldErrors[name];
    return undefined;
  };

  const handleFieldChange = (name: keyof ProfileFormFields, value: string) => {
    setFields((prev) => ({ ...prev, [name]: value }));
    setBannerError(null);
    setConfirmedUpdateEat(null);
    setConfirmDiscardOpen(false);
    if (serverFieldErrors[name]) {
      setServerFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const executeDiscard = () => {
    setFields({
      full_name: customer.fullName,
      phone: customer.phoneE164,
      address: customer.homeArea ?? '',
    });
    setTouched({});
    setServerFieldErrors({});
    setBannerError(null);
    setConfirmedUpdateEat(null);
    setConfirmDiscardOpen(false);
  };

  const handleRequestDiscard = () => {
    if (!hasUnsavedChanges) {
      executeDiscard();
      return;
    }
    setConfirmDiscardOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setConfirmedUpdateEat(null);
    setServerFieldErrors({});
    setConfirmDiscardOpen(false);

    setTouched({
      full_name: true,
      phone: true,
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
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          full_name: fields.full_name,
          phone: fields.phone,
          address: fields.address,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setServerFieldErrors(data.fieldErrors);
        }
        setBannerError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to save profile updates. Your existing details remain unchanged.',
        );
        return;
      }

      // Show confirmation ONLY AFTER the server confirms database commit
      if (response.status === 200 && data?.customer) {
        onProfileSaved(data.customer);
        setConfirmedUpdateEat(
          data.customer.updatedAtEatDisplay || customer.createdAtEatDisplay,
        );
      }
    } catch {
      setBannerError(
        'Could not reach the Entebbe Central Garage server. Your saved details were not altered.',
      );
    } finally {
      setSaving(false);
    }
  };

  const emailClientErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    const emailRes = validateEmailAddress(newEmail);
    if (!emailRes.valid && emailRes.error) {
      errors.new_email = emailRes.error;
    } else if (emailRes.sanitized === customer.email.toLowerCase()) {
      errors.new_email = 'Enter a different email address from your current sign-in email.';
    }

    if (!currentPassword) {
      errors.current_password = 'Enter your current password to verify your identity.';
    } else if (currentPassword.length > 128) {
      errors.current_password = 'Password exceeds maximum length.';
    }
    return errors;
  }, [currentPassword, customer.email, newEmail]);

  const getEmailFormError = (field: 'new_email' | 'current_password'): string | undefined => {
    if (emailServerErrors[field]) return emailServerErrors[field];
    if (emailTouched[field]) return emailClientErrors[field];
    return undefined;
  };

  const handleEmailChangeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setEmailBannerError(null);
    setEmailNotice(null);
    setEmailServerErrors({});
    setEmailTouched({ new_email: true, current_password: true });

    if (Object.keys(emailClientErrors).length > 0) {
      setEmailBannerError('Please resolve the highlighted email-change errors first.');
      return;
    }

    setEmailSubmitting(true);
    try {
      const response = await fetch(`/api/customers/${customer.id}/email-change-request`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          new_email: newEmail,
          current_password: currentPassword,
        }),
      });

      const data = await response.json().catch(() => ({}));
      setCurrentPassword('');

      if (!response.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setEmailServerErrors(data.fieldErrors);
        }
        setEmailBannerError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to start email verification. Your current sign-in email remains unchanged.',
        );
        return;
      }

      setNewEmail('');
      setEmailTouched({});
      setEmailNotice(
        typeof data?.message === 'string'
          ? data.message
          : 'Verification email sent. Confirm via your new inbox to complete the change.',
      );
      await onEmailChangeUpdated?.();
    } catch {
      setEmailBannerError(
        'Network error while contacting the server. Your current sign-in email remains unchanged.',
      );
    } finally {
      setEmailSubmitting(false);
    }
  };

  const handleCancelPendingEmail = async () => {
    setEmailBannerError(null);
    setEmailNotice(null);
    try {
      const response = await fetch(`/api/customers/${customer.id}/email-change-request`, {
        method: 'DELETE',
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (response.ok) {
        setEmailNotice('Pending email change request cancelled.');
        await onEmailChangeUpdated?.();
      }
    } catch {
      setEmailBannerError('Could not cancel pending email request right now.');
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
                Read-only system identity · Managed by server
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

            <div className="rounded-md border border-white/10 bg-[#0B0B0E] px-4 py-3">
              <dt className="text-xs font-medium text-[#A8A29E]">Verified Sign-In Email</dt>
              <dd className="mt-1 flex items-center justify-between gap-2 text-xs font-mono text-[#F5F3EE] break-all">
                <span>{customer.email}</span>
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#D4AF37]/60" aria-hidden="true" />
              </dd>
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
              Your Customer ID, Role, Permissions, and Account Status cannot be modified from the
              profile screen. Updates are locked to your own authenticated account (#{customer.id}).
            </p>
          </div>
        </div>
      </div>

      {/* Right Column: Editable My Profile Form + Verified Email Change Section */}
      <div className="space-y-6 lg:col-span-7">
        {/* Card 1: Personal Contact Details (FR-08) */}
        <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-2xl font-bold text-[#F5F3EE]">My Profile</h3>
                <p className="text-xs text-[#A8A29E]">
                  Edit your permitted personal contact details
                </p>
              </div>
            </div>

            {hasUnsavedChanges && (
              <span className="rounded border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-xs font-medium text-[#D4AF37]">
                Unsaved edits
              </span>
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
                    Your personal details are safely saved to the database. Recorded at{' '}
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

            {confirmDiscardOpen && (
              <div
                role="alertdialog"
                aria-labelledby="discard-dialog-title"
                className="rounded-md border border-[#D4AF37]/45 bg-[#0B0B0E] p-4"
              >
                <p id="discard-dialog-title" className="text-sm font-semibold text-[#F5F3EE]">
                  Discard unsaved changes?
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#A8A29E]">
                  Cancelling will revert the form to your currently saved database values without
                  modifying your account.
                </p>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={executeDiscard}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-rose-400/50 bg-rose-500/15 px-3.5 py-1.5 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Yes, Discard Changes</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardOpen(false)}
                    className="inline-flex min-h-[38px] items-center rounded-md border border-white/15 px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE] transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37] cursor-pointer"
                  >
                    Keep Editing
                  </button>
                </div>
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

            {/* Ugandan & International Phone Number */}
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

            <div className="flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row">
              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={handleRequestDiscard}
                  disabled={saving}
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-white/20 px-5 py-3 text-sm font-semibold text-[#D6D3CD] transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              )}

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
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

        {/* Card 2: Sign-In Email Management (Protected Verification Process) */}
        <div className="rounded-lg border border-white/15 bg-[#121216] p-6 sm:p-8">
          <div className="flex items-start gap-3 border-b border-white/10 pb-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#0B0B0E] text-[#D4AF37]">
              <MailCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-[#F5F3EE]">
                Sign-In Email Change
              </h3>
              <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                Changing your authenticated login email requires current password confirmation and
                verification of the new email address.
              </p>
            </div>
          </div>

          {!emailVerificationConfigured && (
            <div className="mt-4 flex items-start gap-2.5 rounded-md border border-[#D4AF37]/35 bg-[#D4AF37]/10 p-3.5 text-xs leading-relaxed text-[#F5F3EE]">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[#D4AF37]">
                  Email Verification Delivery Not Yet Active
                </p>
                <p className="mt-0.5 text-[#D6D3CD]">
                  No outbound email verification service is configured on this server yet. To
                  protect your account identity, your sign-in email cannot be changed without inbox
                  verification and will remain{' '}
                  <span className="font-mono text-[#F5F3EE]">{customer.email}</span>.
                </p>
              </div>
            </div>
          )}

          {pendingEmailChange && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-100">
              <div>
                <p className="font-semibold text-emerald-300">
                  Pending Verification: <span className="font-mono">{pendingEmailChange.pendingEmail}</span>
                </p>
                <p className="mt-0.5 text-emerald-100/80">
                  Requested {pendingEmailChange.requestedAtEatDisplay}. Your login stays{' '}
                  {customer.email} until verified.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelPendingEmail}
                className="rounded border border-emerald-400/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20 cursor-pointer"
              >
                Cancel Request
              </button>
            </div>
          )}

          <form onSubmit={handleEmailChangeSubmit} noValidate className="mt-5 space-y-4">
            {emailNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-200"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span>{emailNotice}</span>
              </div>
            )}

            {emailBannerError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>{emailBannerError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="profile-new-email"
                  className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
                >
                  New Email Address
                </label>
                <input
                  id="profile-new-email"
                  name="new_email"
                  type="email"
                  autoComplete="email"
                  placeholder="new.email@example.com"
                  value={newEmail}
                  onChange={(e) => {
                    setNewEmail(e.target.value);
                    setEmailBannerError(null);
                    setEmailNotice(null);
                    if (emailServerErrors.new_email) {
                      setEmailServerErrors((prev) => ({ ...prev, new_email: '' }));
                    }
                  }}
                  onBlur={() => setEmailTouched((prev) => ({ ...prev, new_email: true }))}
                  aria-invalid={Boolean(getEmailFormError('new_email'))}
                  className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                    getEmailFormError('new_email')
                      ? 'border-rose-500 focus:border-rose-400'
                      : 'border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {getEmailFormError('new_email') && (
                  <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{getEmailFormError('new_email')}</span>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="profile-current-password"
                  className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
                >
                  Current Password
                </label>
                <div className="relative mt-2">
                  <input
                    id="profile-current-password"
                    name="current_password"
                    type={showCurrentPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Confirm current password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      setEmailBannerError(null);
                      if (emailServerErrors.current_password) {
                        setEmailServerErrors((prev) => ({ ...prev, current_password: '' }));
                      }
                    }}
                    onBlur={() => setEmailTouched((prev) => ({ ...prev, current_password: true }))}
                    aria-invalid={Boolean(getEmailFormError('current_password'))}
                    className={`w-full rounded-md border bg-[#09090B] py-3 pr-11 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                      getEmailFormError('current_password')
                        ? 'border-rose-500 focus:border-rose-400'
                        : 'border-white/15 focus:border-[#D4AF37]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((prev) => !prev)}
                    aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                    className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
                  >
                    {showCurrentPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {getEmailFormError('current_password') && (
                  <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{getEmailFormError('current_password')}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#A8A29E]">
                Validates format, uniqueness, and password before verification dispatch.
              </p>
              <button
                type="submit"
                disabled={emailSubmitting}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/50 bg-[#09090B] px-5 py-2 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#09090B] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
              >
                {emailSubmitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Checking Request...</span>
                  </>
                ) : (
                  <>
                    <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Request Email Verification</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
