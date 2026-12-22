import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { PageLink } from '../context/NavigationContext';
import { apiFetchJson } from '../shared/apiFetch';

export function VerifyEmailPage() {
  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState('Verifying your new sign-in email address...');
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const token = params.get('token')?.trim() || '';

    // Remove the single-use verification token from the address bar immediately
    if (window.location.search) {
      window.history.replaceState({}, '', '/verify-email');
    }

    if (!token || token.length < 20) {
      setStatus('error');
      setMessage('This verification link is invalid or incomplete. Please request a new email change from your dashboard.');
      return;
    }

    let active = true;
    apiFetchJson<{ message?: string; email?: string; error?: string }>(
      '/api/auth/verify-email-change',
      {
        method: 'POST',
        retryOnDbWakeup: true,
        timeoutMs: 26_000,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      },
    ).then((result) => {
      if (!active) return;
      if (result.ok) {
        setStatus('success');
        setVerifiedEmail(result.data?.email || null);
        setMessage(
          result.data?.message || 'Your sign-in email address has been verified and updated.',
        );
      } else {
        setStatus('error');
        setMessage(
          result.errorMessage ||
            'This verification link is invalid or has expired. Please request a new one from your dashboard.',
        );
      }
    });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="flex min-h-[70vh] items-center justify-center bg-[#09090B] px-4 py-16">
      <div className="w-full max-w-lg rounded-lg border border-[#D4AF37]/30 bg-[#121216] p-8 text-center">
        {status === 'verifying' && (
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          </div>
        )}
        {status === 'success' && (
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
        )}
        {status === 'error' && (
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md border border-rose-400/40 bg-rose-500/15 text-rose-300">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
        )}

        <h1 className="font-display mt-5 text-2xl font-bold text-[#F5F3EE]">
          {status === 'verifying'
            ? 'Verifying Email Address'
            : status === 'success'
              ? 'Email Address Updated'
              : 'Verification Failed'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#D6D3CD]">{message}</p>
        {verifiedEmail && (
          <p className="mt-3 font-mono text-sm font-semibold text-[#D4AF37]">{verifiedEmail}</p>
        )}

        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <PageLink
            to="/dashboard"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-[#D4AF37] px-5 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158]"
          >
            Open My Dashboard
          </PageLink>
          <PageLink
            to="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-white/15 px-5 py-2.5 text-sm font-medium text-[#F5F3EE] hover:border-[#D4AF37] hover:text-[#D4AF37]"
          >
            Sign In
          </PageLink>
        </div>
      </div>
    </section>
  );
}
