import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Info,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { type StaffAccount, useAuth } from '../context/AuthContext';
import { useNavigation } from '../context/NavigationContext';
import { apiFetchJson, warmApiDatabase } from '../shared/apiFetch';
import { validateEmailAddress } from '../shared/validation';
import type { CustomerAccount } from './CustomerSignUpForm';

interface CustomerSignInFormProps {
  embedded?: boolean;
  onSwitchToRegister?: () => void;
  onAuthenticated?: (token: string, customer: CustomerAccount) => void;
}

export function CustomerSignInForm({
  embedded = false,
  onSwitchToRegister,
  onAuthenticated,
}: CustomerSignInFormProps) {
  const { authNotice, clearAuthNotice, establishSession, establishStaffSession } = useAuth();
  const { navigate } = useNavigation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({});
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // First-run Administrator Claim state (only shown when no admin account exists in DB)
  const [canClaimAdmin, setCanClaimAdmin] = useState(false);
  const [setupSecretRequired, setSetupSecretRequired] = useState(false);
  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [adminFullName, setAdminFullName] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminJobTitle, setAdminJobTitle] = useState('Workshop Administrator');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [adminSecret, setAdminSecret] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  useEffect(() => {
    warmApiDatabase();
    if (embedded) return;
    let active = true;
    apiFetchJson<{ adminExists?: boolean; setupSecretRequired?: boolean }>(
      '/api/auth/admin-bootstrap/status',
      { timeoutMs: 10_000, retryOnTransient: true },
    ).then((result) => {
      if (active && result.ok && result.data?.adminExists === false) {
        setCanClaimAdmin(true);
        setSetupSecretRequired(Boolean(result.data.setupSecretRequired));
      }
    });
    return () => {
      active = false;
    };
  }, [embedded]);

  const validateFields = (currentEmail: string, currentPassword: string) => {
    const errors: { email?: string; password?: string } = {};
    const emailCheck = validateEmailAddress(currentEmail);
    if (!emailCheck.valid && emailCheck.error) {
      errors.email = emailCheck.error;
    }
    if (!currentPassword) {
      errors.password = 'Enter your password.';
    } else if (currentPassword.length > 128) {
      errors.password = 'Password exceeds maximum length.';
    }
    return { errors, sanitizedEmail: emailCheck.sanitized };
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearAuthNotice();
    setBannerError(null);
    setTouched({ email: true, password: true });

    const { errors, sanitizedEmail } = validateFields(email, password);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiFetchJson<{
        token?: string;
        user?: StaffAccount;
        customer?: CustomerAccount;
        fieldErrors?: Record<string, string>;
        error?: string;
      }>('/api/auth/login', {
        method: 'POST',
        retryOnTransient: true,
        timeoutMs: 15_000,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: sanitizedEmail,
          password,
        }),
      });

      const data = result.data;

      if (!result.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setFieldErrors({
            email: typeof data.fieldErrors.email === 'string' ? data.fieldErrors.email : undefined,
            password:
              typeof data.fieldErrors.password === 'string' ? data.fieldErrors.password : undefined,
          });
        }
        setBannerError(result.errorMessage || 'Invalid email or password.');
        return;
      }

      if (data?.token && data?.user && !data?.customer) {
        if (embedded && onAuthenticated) {
          setBannerError(
            'Workshop staff and administrator accounts must sign in on the main Sign In page.',
          );
          return;
        }
        setPassword('');
        establishStaffSession(data.token, data.user);
        return;
      }

      if (data?.token && data?.customer) {
        setPassword('');
        if (onAuthenticated) {
          onAuthenticated(data.token, data.customer);
        } else {
          establishSession(data.token, data.customer);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAdminSubmitting(true);

    try {
      const result = await apiFetchJson<{
        token?: string;
        user?: StaffAccount;
        fieldErrors?: Record<string, string>;
        error?: string;
      }>('/api/auth/admin-bootstrap', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 15_000,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          full_name: adminFullName,
          phone: adminPhone,
          email: adminEmail,
          job_title: adminJobTitle,
          password: adminPassword,
          confirm_password: adminConfirmPassword,
          setup_secret: adminSecret,
        }),
      });
      const data = result.data;

      if (!result.ok) {
        const firstFieldErr =
          data?.fieldErrors && typeof data.fieldErrors === 'object'
            ? Object.values(data.fieldErrors).find((v) => typeof v === 'string')
            : null;
        setAdminError(
          (firstFieldErr as string) ||
            result.errorMessage ||
            'Could not initialize administrator account.',
        );
        return;
      }

      if (data?.token && data?.user) {
        setAdminPassword('');
        setAdminConfirmPassword('');
        setAdminSecret('');
        establishStaffSession(data.token, data.user);
      }
    } finally {
      setAdminSubmitting(false);
    }
  };

  const handleRegisterNavigation = () => {
    clearAuthNotice();
    if (onSwitchToRegister) {
      onSwitchToRegister();
    } else {
      navigate('/register');
    }
  };

  const displayedEmailError =
    fieldErrors.email ||
    (touched.email ? validateFields(email, password).errors.email : undefined);
  const displayedPasswordError =
    fieldErrors.password ||
    (touched.password ? validateFields(email, password).errors.password : undefined);

  return (
    <div className={embedded ? '' : 'space-y-6'}>
      <div className={embedded ? '' : 'rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-8'}>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F5F3EE]">
              Account Sign In
            </h2>
            <p className="mt-1.5 text-sm text-[#A8A29E]">
              Sign in with your email address and password to access your customer portal or
              workshop workspace.
            </p>
          </div>

          {authNotice && (
            <div
              role="status"
              className={`flex items-start gap-2.5 rounded-md border p-3.5 text-sm ${
                authNotice.type === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F5F3EE]'
              }`}
            >
              {authNotice.type === 'success' ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" aria-hidden="true" />
              )}
              <span>{authNotice.message}</span>
            </div>
          )}

          {bannerError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{bannerError}</span>
            </div>
          )}

          {/* Email Address */}
          <div>
            <label
              htmlFor="signin-email"
              className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
            >
              Email Address <span className="text-[#D4AF37]">*</span>
            </label>
            <input
              id="signin-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setBannerError(null);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }}
              onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
              aria-invalid={Boolean(displayedEmailError)}
              aria-describedby={displayedEmailError ? 'err-signin-email' : undefined}
              className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                displayedEmailError
                  ? 'border-rose-500 focus:border-rose-400'
                  : 'border-white/15 focus:border-[#D4AF37]'
              }`}
            />
            {displayedEmailError && (
              <p
                id="err-signin-email"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{displayedEmailError}</span>
              </p>
            )}
          </div>

          {/* Password + Visibility Toggle + Forgot Password */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="signin-password"
                className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
              >
                Password <span className="text-[#D4AF37]">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  clearAuthNotice();
                  navigate('/forgot-password');
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] underline-offset-4 hover:underline cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Forgot password?</span>
              </button>
            </div>

            <div className="relative mt-2">
              <input
                id="signin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setBannerError(null);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({ ...prev, password: undefined }));
                  }
                }}
                onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                aria-invalid={Boolean(displayedPasswordError)}
                aria-describedby={displayedPasswordError ? 'err-signin-password' : undefined}
                className={`w-full rounded-md border bg-[#09090B] py-3 pr-12 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                  displayedPasswordError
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

            {displayedPasswordError && (
              <p
                id="err-signin-password"
                role="alert"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{displayedPasswordError}</span>
              </p>
            )}
          </div>

          <div className="border-t border-white/10 pt-5">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? 'Verifying Credentials...' : 'Sign In'}</span>
            </button>

            <p className="mt-4 text-center text-xs text-[#D6D3CD]">
              New customer?{' '}
              <button
                type="button"
                onClick={handleRegisterNavigation}
                className="font-semibold text-[#D4AF37] underline-offset-4 hover:underline cursor-pointer"
              >
                Create a customer account
              </button>
            </p>
          </div>
        </form>
      </div>

      {/* First-Run Workshop Administrator Setup (Shown only when DB has 0 admin accounts) */}
      {!embedded && canClaimAdmin && (
        <div className="rounded-lg border border-white/10 bg-[#121216] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[#F5F3EE]">
                  First-Time Workshop Setup
                </p>
                <p className="text-xs text-[#A8A29E]">
                  No administrator account is set up yet. Initialize the primary workshop admin to
                  provision managers and mechanics.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminSetup((prev) => !prev)}
              className="rounded-md border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] whitespace-nowrap hover:bg-[#D4AF37] hover:text-[#09090B] cursor-pointer"
            >
              {showAdminSetup ? 'Hide Setup' : 'Initialize Admin Account'}
            </button>
          </div>

          {showAdminSetup && (
            <form onSubmit={handleBootstrapAdmin} className="mt-5 space-y-4 border-t border-white/10 pt-5">
              {adminError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>{adminError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    placeholder="e.g. Garage Director"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={adminPhone}
                    onChange={(e) => setAdminPhone(e.target.value)}
                    placeholder="+256772418920"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Admin Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="admin@entebbecentralgarage.ug"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Job Title
                  </label>
                  <input
                    type="text"
                    value={adminJobTitle}
                    onChange={(e) => setAdminJobTitle(e.target.value)}
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Admin Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Min 8 chars: upper, lower, digit & symbol"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminConfirmPassword}
                    onChange={(e) => setAdminConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              </div>

              {setupSecretRequired && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#D6D3CD]">
                    Server Setup Secret *
                  </label>
                  <input
                    type="password"
                    required
                    value={adminSecret}
                    onChange={(e) => setAdminSecret(e.target.value)}
                    placeholder="ADMIN_SETUP_SECRET"
                    className="min-h-[42px] w-full rounded-md border border-white/15 bg-[#09090B] px-3 py-2 font-mono text-sm text-[#F5F3EE] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={adminSubmitting}
                className="min-h-[42px] w-full rounded-md bg-[#D4AF37] px-5 py-2.5 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-60 cursor-pointer"
              >
                {adminSubmitting
                  ? 'Creating Administrator...'
                  : 'Create Primary Administrator Account'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
