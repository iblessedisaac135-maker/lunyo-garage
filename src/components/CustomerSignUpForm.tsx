import { FormEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  evaluatePasswordStrength,
  normalizePhone,
  validateEmailAddress,
  validateFullName,
  validateHomeArea,
} from '../shared/validation';

export interface CustomerAccount {
  id: number;
  accountCode: string;
  fullName: string;
  phoneE164: string;
  email: string;
  homeArea: string | null;
  role: 'customer';
  status: 'active';
  createdAtEatIso: string;
  createdAtEatDisplay: string;
  updatedAtEatIso?: string;
  updatedAtEatDisplay?: string;
}

interface CustomerSignUpFormProps {
  onAuthenticated: (token: string, customer: CustomerAccount, justRegistered: boolean) => void;
}

type AuthMode = 'register' | 'login';

interface RegisterFields {
  full_name: string;
  phone: string;
  email: string;
  address: string;
  password: string;
  confirm_password: string;
}

export function CustomerSignUpForm({ onAuthenticated }: CustomerSignUpFormProps) {
  const [mode, setMode] = useState<AuthMode>('register');

  // Sign-Up state
  const [fields, setFields] = useState<RegisterFields>({
    full_name: '',
    phone: '',
    email: '',
    address: '',
    password: '',
    confirm_password: '',
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({});
  const [formBannerError, setFormBannerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Post-DB Confirmation State (ONLY set after HTTP 201 from server)
  const [confirmedRegistration, setConfirmedRegistration] = useState<{
    token: string;
    customer: CustomerAccount;
  } | null>(null);

  // Sign-In state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginErrors, setLoginErrors] = useState<Record<string, string>>({});
  const [loginBannerError, setLoginBannerError] = useState<string | null>(null);
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  const phonePreview = useMemo(() => normalizePhone(fields.phone), [fields.phone]);
  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(fields.password),
    [fields.password],
  );

  const clientFieldErrors = useMemo(() => {
    const errors: Record<string, string> = {};

    const nameRes = validateFullName(fields.full_name);
    if (!nameRes.valid && nameRes.error) errors.full_name = nameRes.error;

    if (!phonePreview.valid && phonePreview.error) errors.phone = phonePreview.error;

    const emailRes = validateEmailAddress(fields.email);
    if (!emailRes.valid && emailRes.error) errors.email = emailRes.error;

    const addressRes = validateHomeArea(fields.address);
    if (!addressRes.valid && addressRes.error) errors.address = addressRes.error;

    if (!passwordStrength.valid && passwordStrength.error) {
      errors.password = passwordStrength.error;
    }

    if (!fields.confirm_password) {
      errors.confirm_password = 'Please confirm your password.';
    } else if (fields.password !== fields.confirm_password) {
      errors.confirm_password = 'Passwords do not match.';
    }

    return errors;
  }, [fields, phonePreview, passwordStrength]);

  const getFieldError = (name: keyof RegisterFields): string | undefined => {
    if (serverFieldErrors[name]) return serverFieldErrors[name];
    if (touched[name]) return clientFieldErrors[name];
    return undefined;
  };

  const handleFieldChange = (name: keyof RegisterFields, value: string) => {
    setFields((prev) => ({ ...prev, [name]: value }));
    setFormBannerError(null);
    if (serverFieldErrors[name]) {
      setServerFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleFieldBlur = (name: keyof RegisterFields) => {
    setTouched((prev) => ({ ...prev, [name]: true }));
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormBannerError(null);
    setServerFieldErrors({});

    setTouched({
      full_name: true,
      phone: true,
      email: true,
      address: true,
      password: true,
      confirm_password: true,
    });

    if (Object.keys(clientFieldErrors).length > 0) {
      setFormBannerError('Please resolve the highlighted errors before creating your account.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: fields.full_name,
          phone: fields.phone,
          email: fields.email,
          address: fields.address,
          password: fields.password,
          confirm_password: fields.confirm_password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setServerFieldErrors(data.fieldErrors);
        }
        setFormBannerError(
          typeof data?.error === 'string'
            ? data.error
            : 'Unable to complete registration. Please check your details.',
        );
        return;
      }

      // Only show "Account Created Successfully" AFTER DB confirms HTTP 201 save
      if (response.status === 201 && data?.token && data?.customer) {
        setConfirmedRegistration({
          token: data.token,
          customer: data.customer,
        });
      }
    } catch {
      setFormBannerError(
        'Could not reach the Lunyo Garage server. Please check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginBannerError(null);
    setLoginErrors({});

    const nextErrors: Record<string, string> = {};
    if (!loginIdentifier.trim()) {
      nextErrors.identifier = 'Enter your phone number or email address.';
    }
    if (!loginPassword) {
      nextErrors.password = 'Enter your password.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setLoginErrors(nextErrors);
      return;
    }

    setLoginSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          identifier: loginIdentifier,
          password: loginPassword,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setLoginErrors(data.fieldErrors);
        }
        setLoginBannerError(
          typeof data?.error === 'string' ? data.error : 'Sign-in failed. Please try again.',
        );
        return;
      }

      if (data?.token && data?.customer) {
        onAuthenticated(data.token, data.customer, false);
      } else if (data?.user && !data?.customer) {
        setLoginBannerError(
          'Staff and administrator accounts cannot access the public customer portal.',
        );
      }
    } catch {
      setLoginBannerError('Unable to reach the Lunyo Garage server. Please try again.');
    } finally {
      setLoginSubmitting(false);
    }
  };

  const strengthBarFillCount = passwordStrength.score;
  const strengthTextColor =
    passwordStrength.score >= 4
      ? 'text-emerald-400'
      : passwordStrength.score === 3
        ? 'text-[#D4AF37]'
        : passwordStrength.score === 2
          ? 'text-amber-400'
          : passwordStrength.score === 1
            ? 'text-rose-400'
            : 'text-[#A8A29E]';

  const getSegmentClass = (index: number) => {
    if (strengthBarFillCount < index) return 'bg-white/10';
    if (passwordStrength.score >= 4) return 'bg-emerald-500';
    if (passwordStrength.score === 3) return 'bg-[#D4AF37]';
    if (passwordStrength.score === 2) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  if (confirmedRegistration) {
    const { customer, token } = confirmedRegistration;
    return (
      <div className="rounded-lg border border-[#D4AF37]/45 bg-[#121216] p-6 sm:p-8">
        <div className="flex items-start gap-4 border-b border-white/10 pb-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
              Database Confirmed
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold text-[#F5F3EE]">
              Account Created Successfully
            </h2>
            <p className="mt-1.5 text-sm text-[#D6D3CD]">
              Your Lunyo Garage customer profile is securely saved and locked to your private
              account.
            </p>
          </div>
        </div>

        <dl className="mt-6 grid grid-cols-1 gap-4 rounded-md border border-white/10 bg-[#0B0B0E] p-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[#A8A29E]">Account Reference</dt>
            <dd className="mt-1 font-mono font-semibold tabular-nums text-[#D4AF37]">
              {customer.accountCode}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#A8A29E]">Assigned Role</dt>
            <dd className="mt-1 font-semibold text-[#F5F3EE] capitalize">{customer.role}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#A8A29E]">Full Name</dt>
            <dd className="mt-1 font-medium text-[#F5F3EE]">{customer.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs text-[#A8A29E]">Registered Phone Number</dt>
            <dd className="mt-1 font-mono tabular-nums text-[#F5F3EE]">{customer.phoneE164}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-[#A8A29E]">Registered Date &amp; Time (Uganda EAT)</dt>
            <dd className="mt-1 font-mono text-xs tabular-nums text-[#D6D3CD] sm:text-sm">
              {customer.createdAtEatDisplay}
            </dd>
          </div>
        </dl>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => onAuthenticated(token, customer, true)}
            className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Open My Private Account Portal</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-8">
      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Customer account options"
        className="mb-7 grid grid-cols-2 gap-1 rounded-md border border-white/10 bg-[#0A0A0D] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          onClick={() => {
            setMode('register');
            setLoginBannerError(null);
          }}
          className={`min-h-[42px] rounded px-3 py-2 text-xs font-semibold tracking-wide whitespace-nowrap transition-colors sm:text-sm cursor-pointer ${
            mode === 'register'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          Customer Sign-Up
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          onClick={() => {
            setMode('login');
            setFormBannerError(null);
          }}
          className={`min-h-[42px] rounded px-3 py-2 text-xs font-semibold tracking-wide whitespace-nowrap transition-colors sm:text-sm cursor-pointer ${
            mode === 'login'
              ? 'bg-[#D4AF37] text-[#09090B]'
              : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
          }`}
        >
          Existing Customer Sign In
        </button>
      </div>

      {mode === 'register' ? (
        <form onSubmit={handleRegisterSubmit} noValidate className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F5F3EE]">
              Create Customer Account
            </h2>
            <p className="mt-1.5 text-sm text-[#A8A29E]">
              Register once for private vehicle and repair tracking at Lunyo Garage.
            </p>
          </div>

          {formBannerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{formBannerError}</span>
            </div>
          )}

          {/* Full Name */}
          <div>
            <label
              htmlFor="reg-full-name"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Full Name <span className="text-[#D4AF37]">*</span>
            </label>
            <input
              id="reg-full-name"
              name="full_name"
              type="text"
              autoComplete="name"
              placeholder="e.g. Samuel Mukasa"
              value={fields.full_name}
              onChange={(e) => handleFieldChange('full_name', e.target.value)}
              onBlur={() => handleFieldBlur('full_name')}
              aria-invalid={Boolean(getFieldError('full_name'))}
              aria-describedby={getFieldError('full_name') ? 'err-full-name' : undefined}
              className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                getFieldError('full_name')
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#D4AF37]'
              }`}
            />
            {getFieldError('full_name') && (
              <p
                id="err-full-name"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{getFieldError('full_name')}</span>
              </p>
            )}
          </div>

          {/* Ugandan Phone & Email */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="reg-phone"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Phone Number (Ugandan or International) <span className="text-[#D4AF37]">*</span>
              </label>
              <input
                id="reg-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0772123456 or +447700900123"
                value={fields.phone}
                onChange={(e) => handleFieldChange('phone', e.target.value)}
                onBlur={() => handleFieldBlur('phone')}
                aria-invalid={Boolean(getFieldError('phone'))}
                aria-describedby="hint-phone"
                className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 font-mono text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  getFieldError('phone')
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              {getFieldError('phone') ? (
                <p
                  id="hint-phone"
                  role="alert"
                  className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{getFieldError('phone')}</span>
                </p>
              ) : phonePreview.valid && phonePreview.e164 ? (
                <p id="hint-phone" className="mt-1.5 text-xs text-[#D4AF37]">
                  Saved as canonical ID:{' '}
                  <span className="font-mono tabular-nums">{phonePreview.e164}</span>
                </p>
              ) : (
                <p id="hint-phone" className="mt-1.5 text-xs text-[#A8A29E]">
                  Accepts Ugandan (07XX / +256) and international (+...) phone numbers.
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="reg-email"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Email Address <span className="text-[#D4AF37]">*</span>
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="name@example.com"
                value={fields.email}
                onChange={(e) => handleFieldChange('email', e.target.value)}
                onBlur={() => handleFieldBlur('email')}
                aria-invalid={Boolean(getFieldError('email'))}
                aria-describedby={getFieldError('email') ? 'err-email' : undefined}
                className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  getFieldError('email')
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              {getFieldError('email') && (
                <p
                  id="err-email"
                  role="alert"
                  className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{getFieldError('email')}</span>
                </p>
              )}
            </div>
          </div>

          {/* Home Area / Address (Optional) */}
          <div>
            <label
              htmlFor="reg-address"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Home Area / Address <span className="text-[#A8A29E] lowercase">(optional)</span>
            </label>
            <input
              id="reg-address"
              name="address"
              type="text"
              autoComplete="street-address"
              placeholder="e.g. Lunyo, Entebbe"
              value={fields.address}
              onChange={(e) => handleFieldChange('address', e.target.value)}
              onBlur={() => handleFieldBlur('address')}
              aria-invalid={Boolean(getFieldError('address'))}
              aria-describedby={getFieldError('address') ? 'err-address' : undefined}
              className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                getFieldError('address')
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#D4AF37]'
              }`}
            />
            {getFieldError('address') && (
              <p
                id="err-address"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{getFieldError('address')}</span>
              </p>
            )}
          </div>

          {/* Password + Strength Bar */}
          <div>
            <label
              htmlFor="reg-password"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Password <span className="text-[#D4AF37]">*</span>
            </label>
            <div className="relative mt-2">
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a strong password"
                value={fields.password}
                onChange={(e) => handleFieldChange('password', e.target.value)}
                onBlur={() => handleFieldBlur('password')}
                aria-invalid={Boolean(getFieldError('password'))}
                aria-describedby="password-strength-info"
                className={`w-full rounded-md border bg-[#09090B] py-3 pr-12 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  getFieldError('password')
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Password Strength Bar */}
            <div id="password-strength-info" className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A8A29E]">Password Strength</span>
                <span className={`font-semibold ${strengthTextColor}`}>
                  {passwordStrength.label === 'Empty' ? 'Not set' : passwordStrength.label}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="grid grid-cols-4 gap-1.5"
              >
                <div className={`h-1.5 rounded-full transition-colors ${getSegmentClass(1)}`} />
                <div className={`h-1.5 rounded-full transition-colors ${getSegmentClass(2)}`} />
                <div className={`h-1.5 rounded-full transition-colors ${getSegmentClass(3)}`} />
                <div className={`h-1.5 rounded-full transition-colors ${getSegmentClass(4)}`} />
              </div>

              <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
                {[
                  { ok: passwordStrength.rules.minLength, label: '8+ characters' },
                  { ok: passwordStrength.rules.hasUppercase, label: 'Uppercase (A-Z)' },
                  { ok: passwordStrength.rules.hasLowercase, label: 'Lowercase (a-z)' },
                  { ok: passwordStrength.rules.hasNumber, label: 'Number (0-9)' },
                  { ok: passwordStrength.rules.hasSymbol, label: 'Symbol (!@#$)' },
                ].map((rule) => (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-1.5 ${
                      rule.ok ? 'text-[#D4AF37]' : 'text-[#8C887F]'
                    }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        rule.ok ? 'opacity-100' : 'opacity-30'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>

              {getFieldError('password') && (
                <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-400">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{getFieldError('password')}</span>
                </p>
              )}
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label
              htmlFor="reg-confirm-password"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Confirm Password <span className="text-[#D4AF37]">*</span>
            </label>
            <div className="relative mt-2">
              <input
                id="reg-confirm-password"
                name="confirm_password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={fields.confirm_password}
                onChange={(e) => handleFieldChange('confirm_password', e.target.value)}
                onBlur={() => handleFieldBlur('confirm_password')}
                aria-invalid={Boolean(getFieldError('confirm_password'))}
                aria-describedby={
                  getFieldError('confirm_password') ? 'err-confirm-password' : undefined
                }
                className={`w-full rounded-md border bg-[#09090B] py-3 pr-12 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  getFieldError('confirm_password')
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {getFieldError('confirm_password') && (
              <p
                id="err-confirm-password"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{getFieldError('confirm_password')}</span>
              </p>
            )}
          </div>

          <div className="border-t border-white/10 pt-5">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Saving to Database...' : 'Create Customer Account'}</span>
            </button>

            <p className="mt-4 text-center text-xs text-[#D6D3CD]">
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setFormBannerError(null);
                }}
                className="font-semibold text-[#D4AF37] underline-offset-4 hover:underline cursor-pointer"
              >
                Sign in
              </button>
            </p>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-[#A8A29E]">
              <Lock className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
              <span>
                Registered strictly as Customer · Password hashed on server · Saved in Uganda EAT
                time
              </span>
            </p>
          </div>
        </form>
      ) : (
        <form onSubmit={handleLoginSubmit} noValidate className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F5F3EE]">
              Customer Sign In
            </h2>
            <p className="mt-1.5 text-sm text-[#A8A29E]">
              Sign in with your phone number or email address to access your private records.
            </p>
          </div>

          {loginBannerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{loginBannerError}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="login-identifier"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Phone Number or Email <span className="text-[#D4AF37]">*</span>
            </label>
            <input
              id="login-identifier"
              type="text"
              autoComplete="username"
              placeholder="0772123456, +447700900123, or name@example.com"
              value={loginIdentifier}
              onChange={(e) => {
                setLoginIdentifier(e.target.value);
                setLoginBannerError(null);
              }}
              aria-invalid={Boolean(loginErrors.identifier)}
              className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                loginErrors.identifier
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#D4AF37]'
              }`}
            />
            {loginErrors.identifier && (
              <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{loginErrors.identifier}</span>
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Password <span className="text-[#D4AF37]">*</span>
            </label>
            <div className="relative mt-2">
              <input
                id="login-password"
                type={showLoginPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={loginPassword}
                onChange={(e) => {
                  setLoginPassword(e.target.value);
                  setLoginBannerError(null);
                }}
                aria-invalid={Boolean(loginErrors.password)}
                className={`w-full rounded-md border bg-[#09090B] py-3 pr-12 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  loginErrors.password
                    ? 'border-rose-500 focus:border-rose-400'
                    : 'border-white/15 focus:border-[#D4AF37]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowLoginPassword((prev) => !prev)}
                aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
              >
                {showLoginPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {loginErrors.password && (
              <p role="alert" className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{loginErrors.password}</span>
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loginSubmitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{loginSubmitting ? 'Verifying...' : 'Sign In to My Account'}</span>
          </button>

          <p className="text-center text-xs text-[#D6D3CD]">
            Need a customer account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setLoginBannerError(null);
              }}
              className="font-semibold text-[#D4AF37] underline-offset-4 hover:underline cursor-pointer"
            >
              Create account
            </button>
          </p>
        </form>
      )}
    </div>
  );
}
