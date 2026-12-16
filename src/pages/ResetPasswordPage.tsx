import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { useAuth } from '../context/AuthContext';
import { PageLink, useNavigation } from '../context/NavigationContext';
import { apiFetchJson, warmApiDatabase } from '../shared/apiFetch';
import { evaluatePasswordStrength } from '../shared/validation';

function extractInitialToken(): string {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('token')?.trim() || '';
  if (raw) {
    // Strip sensitive token from address bar once captured in memory
    window.history.replaceState({ route: '/reset-password' }, '', '/reset-password');
  }
  return raw;
}

export function ResetPasswordPage() {
  const { navigate } = useNavigation();
  const { clearSessionAfterPasswordReset } = useAuth();

  const [token, setToken] = useState<string>(() => extractInitialToken());
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [touched, setTouched] = useState<{
    token?: boolean;
    new_password?: boolean;
    confirm_password?: boolean;
  }>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Token pre-check when landing from a reset link
  const [checkingToken, setCheckingToken] = useState<boolean>(() => Boolean(token));
  const [tokenRejectedError, setTokenRejectedError] = useState<string | null>(null);
  const [tokenExpiresEat, setTokenExpiresEat] = useState<string | null>(null);

  // Confirmed DB completion state (ONLY set after HTTP 200 OK)
  const [resetCompletedEat, setResetCompletedEat] = useState<string | null>(null);

  useEffect(() => {
    warmApiDatabase();
    let cancelled = false;
    const initialUrlToken = token;

    if (!initialUrlToken) {
      setCheckingToken(false);
      return;
    }

    async function verifyLinkToken() {
      setCheckingToken(true);
      try {
        const result = await apiFetchJson<{
          valid?: boolean;
          expiresAtEatDisplay?: string | null;
          error?: string;
        }>('/api/auth/reset-password/validate', {
          method: 'POST',
          retryOnTransient: true,
          timeoutMs: 12_000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: initialUrlToken }),
        });
        if (cancelled) return;

        if (result.networkError) {
          setBannerError(
            result.errorMessage || 'Unable to verify your reset link right now. Please try again.',
          );
          return;
        }

        const data = result.data;
        if (!result.ok || !data?.valid) {
          setTokenRejectedError(
            result.errorMessage ||
              'This password reset link or code has expired or has already been used. Please request a new one.',
          );
          setTokenExpiresEat(null);
        } else {
          setTokenRejectedError(null);
          setTokenExpiresEat(data.expiresAtEatDisplay || null);
        }
      } finally {
        if (!cancelled) {
          setCheckingToken(false);
        }
      }
    }

    verifyLinkToken();
    return () => {
      cancelled = true;
    };
    // Run only once for the initial URL-captured token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);

  const clientErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      errors.token = 'Reset link code is required.';
    } else if (trimmedToken.length < 20 || !/^[A-Za-z0-9_-]+$/.test(trimmedToken)) {
      errors.token = 'Enter a valid reset code from your instructions.';
    }

    if (!passwordStrength.valid && passwordStrength.error) {
      errors.new_password = passwordStrength.error;
    }

    if (!confirmPassword) {
      errors.confirm_password = 'Please confirm your new password.';
    } else if (newPassword !== confirmPassword) {
      errors.confirm_password = 'Passwords do not match.';
    }

    return errors;
  }, [confirmPassword, newPassword, passwordStrength, token]);

  const getFieldError = (field: 'token' | 'new_password' | 'confirm_password') => {
    if (serverErrors[field]) return serverErrors[field];
    if (touched[field]) return clientErrors[field];
    return undefined;
  };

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
    if (passwordStrength.score < index) return 'bg-white/10';
    if (passwordStrength.score >= 4) return 'bg-emerald-500';
    if (passwordStrength.score === 3) return 'bg-[#D4AF37]';
    if (passwordStrength.score === 2) return 'bg-amber-500';
    return 'bg-rose-500';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBannerError(null);
    setServerErrors({});
    setTouched({ token: true, new_password: true, confirm_password: true });

    if (Object.keys(clientErrors).length > 0) {
      setBannerError('Please resolve the highlighted errors before setting your new password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiFetchJson<{
        updatedAtEatDisplay?: string;
        fieldErrors?: Record<string, string>;
        error?: string;
      }>('/api/auth/reset-password', {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 15_000,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          token: token.trim(),
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });

      const data = result.data;

      if (!result.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setServerErrors(data.fieldErrors);
        }
        const message =
          result.errorMessage ||
          'Unable to reset your password. Please request a new reset link.';
        setBannerError(message);

        if (data?.fieldErrors?.token) {
          setTokenRejectedError(message);
        }
        return;
      }

      // Show "Password reset successful! Please log in" ONLY AFTER DB commit succeeds
      if (result.status === 200) {
        setNewPassword('');
        setConfirmPassword('');
        setToken('');
        clearSessionAfterPasswordReset();
        setResetCompletedEat(data?.updatedAtEatDisplay || 'Recorded in East Africa Time (EAT)');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Entebbe Central Garage · Security Update"
        title="Set New Password"
        description="Verify your one-time reset link or code and create a strong new password for your Entebbe Central Garage account."
        currentPageLabel="Set New Password"
      />

      <section className="bg-[#09090B] py-14 lg:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* Left Security Guarantees */}
            <div className="space-y-6 lg:col-span-5">
              <div className="rounded-lg border border-white/10 bg-[#121216] p-6 sm:p-7">
                <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                  Password Safety Guarantees
                </p>
                <h2 className="font-display mt-2 text-2xl font-bold text-[#F5F3EE]">
                  What Happens When You Reset
                </h2>

                <ul className="mt-6 space-y-5 border-t border-white/10 pt-6 text-sm">
                  <li className="flex items-start gap-3">
                    <KeyRound
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">One-Time Code Cancelled</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        Once your new password is saved, this reset link or code is permanently
                        invalidated and can never be reused.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <Lock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">Old Devices Signed Out</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        All active sessions across browsers and devices are automatically signed out
                        for your protection.
                      </p>
                    </div>
                  </li>

                  <li className="flex items-start gap-3">
                    <Clock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold text-[#F5F3EE]">Uganda EAT Activity Record</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A8A29E]">
                        The exact password change timestamp is logged in East Africa Time (EAT).
                      </p>
                    </div>
                  </li>
                </ul>
              </div>
            </div>

            {/* Right Reset Card */}
            <div className="lg:col-span-7">
              <div className="rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-6 sm:p-8">
                {resetCompletedEat ? (
                  <div className="space-y-6">
                    <div className="flex items-start gap-4 border-b border-white/10 pb-6">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
                        <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold tracking-wider text-[#D4AF37] uppercase">
                          Database Confirmed
                        </p>
                        <h2 className="font-display mt-1 text-2xl font-bold text-[#F5F3EE]">
                          Password reset successful! Please log in
                        </h2>
                        <p className="mt-1.5 text-sm text-[#D6D3CD]">
                          Your new password is encrypted and saved. All previous sessions have been
                          signed out, and your reset code is permanently cancelled.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-md border border-white/10 bg-[#0B0B0E] p-4 text-xs">
                      <p className="text-[#A8A29E]">Recorded Time (East Africa Time)</p>
                      <p className="mt-1 font-mono tabular-nums text-[#F5F3EE]">
                        {resetCompletedEat}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate('/login', { replace: true })}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-6 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] cursor-pointer"
                    >
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                      <span>Proceed to Customer Sign In</span>
                    </button>
                  </div>
                ) : checkingToken ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                    <Loader2 className="h-7 w-7 animate-spin text-[#D4AF37]" aria-hidden="true" />
                    <p className="text-sm font-semibold text-[#F5F3EE]">
                      Verifying your reset link...
                    </p>
                    <p className="text-xs text-[#A8A29E]">
                      Checking single-use status and 15-minute expiry in Uganda EAT time.
                    </p>
                  </div>
                ) : tokenRejectedError ? (
                  <div className="space-y-6">
                    <div
                      role="alert"
                      className="flex items-start gap-3 rounded-md border border-rose-500/40 bg-rose-500/10 p-5 text-sm text-rose-100"
                    >
                      <AlertCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-rose-400"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-rose-300">
                          Reset Link or Code Unavailable
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-rose-100/90">
                          {tokenRejectedError}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => navigate('/forgot-password')}
                        className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-md bg-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158] cursor-pointer"
                      >
                        <KeyRound className="h-4 w-4" aria-hidden="true" />
                        <span>Request a New Password Reset</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTokenRejectedError(null);
                          setServerErrors({});
                          setBannerError(null);
                        }}
                        className="inline-flex min-h-[46px] items-center justify-center rounded-md border border-white/15 px-5 py-3 text-sm font-semibold text-[#F5F3EE] transition-colors hover:border-[#D4AF37]/60 hover:text-[#D4AF37] cursor-pointer"
                      >
                        Enter Another Code
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} noValidate className="space-y-5">
                    <div>
                      <h2 className="font-display text-2xl font-bold text-[#F5F3EE]">
                        Create a New Password
                      </h2>
                      <p className="mt-1.5 text-sm text-[#A8A29E]">
                        Choose a strong password that you have not used elsewhere.
                      </p>
                    </div>

                    {tokenExpiresEat && (
                      <div className="flex items-center gap-2 rounded-md border border-[#D4AF37]/30 bg-[#0B0B0E] px-3.5 py-2.5 text-xs text-[#D4AF37]">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Reset link verified · Expires{' '}
                          <span className="font-mono tabular-nums">{tokenExpiresEat}</span>
                        </span>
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

                    {/* Reset Token / Code */}
                    <div>
                      <label
                        htmlFor="reset-token"
                        className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
                      >
                        One-Time Reset Code <span className="text-[#D4AF37]">*</span>
                      </label>
                      <input
                        id="reset-token"
                        name="token"
                        type="text"
                        autoComplete="one-time-code"
                        placeholder="Paste the reset code or open the reset link"
                        value={token}
                        onChange={(e) => {
                          setToken(e.target.value);
                          setBannerError(null);
                          setServerErrors((prev) => ({ ...prev, token: '' }));
                        }}
                        onBlur={() => setTouched((prev) => ({ ...prev, token: true }))}
                        aria-invalid={Boolean(getFieldError('token'))}
                        className={`mt-2 w-full rounded-md border bg-[#09090B] px-4 py-3 font-mono text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                          getFieldError('token')
                            ? 'border-rose-500 focus:border-rose-400'
                            : 'border-white/15 focus:border-[#D4AF37]'
                        }`}
                      />
                      {getFieldError('token') && (
                        <p
                          role="alert"
                          className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                        >
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{getFieldError('token')}</span>
                        </p>
                      )}
                    </div>

                    {/* New Password + Strength Bar */}
                    <div>
                      <label
                        htmlFor="reset-new-password"
                        className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
                      >
                        New Password <span className="text-[#D4AF37]">*</span>
                      </label>
                      <div className="relative mt-2">
                        <input
                          id="reset-new-password"
                          name="new_password"
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Create a strong new password"
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            setBannerError(null);
                            setServerErrors((prev) => ({ ...prev, new_password: '' }));
                          }}
                          onBlur={() => setTouched((prev) => ({ ...prev, new_password: true }))}
                          aria-invalid={Boolean(getFieldError('new_password'))}
                          aria-describedby="reset-strength-info"
                          className={`w-full rounded-md border bg-[#09090B] py-3 pr-12 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                            getFieldError('new_password')
                              ? 'border-rose-500 focus:border-rose-400'
                              : 'border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((prev) => !prev)}
                          aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                          className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-[#A8A29E] transition-colors hover:text-[#D4AF37] cursor-pointer"
                        >
                          {showNewPassword ? (
                            <EyeOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>

                      <div id="reset-strength-info" className="mt-3 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#A8A29E]">Password Strength</span>
                          <span className={`font-semibold ${strengthTextColor}`}>
                            {passwordStrength.label === 'Empty'
                              ? 'Not set'
                              : passwordStrength.label}
                          </span>
                        </div>
                        <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-colors ${getSegmentClass(1)}`}
                          />
                          <div
                            className={`h-1.5 rounded-full transition-colors ${getSegmentClass(2)}`}
                          />
                          <div
                            className={`h-1.5 rounded-full transition-colors ${getSegmentClass(3)}`}
                          />
                          <div
                            className={`h-1.5 rounded-full transition-colors ${getSegmentClass(4)}`}
                          />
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

                        {getFieldError('new_password') && (
                          <p
                            role="alert"
                            className="flex items-start gap-1.5 text-xs text-rose-400"
                          >
                            <AlertCircle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{getFieldError('new_password')}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Confirm New Password */}
                    <div>
                      <label
                        htmlFor="reset-confirm-password"
                        className="block text-xs font-semibold tracking-wide text-[#D6D3CD] uppercase"
                      >
                        Confirm New Password <span className="text-[#D4AF37]">*</span>
                      </label>
                      <div className="relative mt-2">
                        <input
                          id="reset-confirm-password"
                          name="confirm_password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="Re-enter your new password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            setBannerError(null);
                            setServerErrors((prev) => ({ ...prev, confirm_password: '' }));
                          }}
                          onBlur={() =>
                            setTouched((prev) => ({ ...prev, confirm_password: true }))
                          }
                          aria-invalid={Boolean(getFieldError('confirm_password'))}
                          className={`w-full rounded-md border bg-[#09090B] py-3 pr-12 pl-4 text-sm text-[#F5F3EE] placeholder-[#6B675E] transition-colors focus:outline-none ${
                            getFieldError('confirm_password')
                              ? 'border-rose-500 focus:border-rose-400'
                              : 'border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={
                            showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                          }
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
                          role="alert"
                          className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"
                        >
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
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
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Saving New Password...</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-4 w-4" aria-hidden="true" />
                            <span>Set New Password</span>
                          </>
                        )}
                      </button>

                      <p className="mt-4 text-center text-xs text-[#A8A29E]">
                        Need a fresh link or code?{' '}
                        <PageLink
                          to="/forgot-password"
                          className="font-semibold text-[#D4AF37] underline-offset-4 hover:underline"
                        >
                          Request a new reset
                        </PageLink>
                      </p>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
