import { isPrivateOrLocalHostname } from '../utils/ipGuard.ts';

export interface PasswordResetNotificationPayload {
  channel: 'email' | 'phone';
  recipient: string;
  fullName: string;
  accountCode: string | null;
  resetCode: string;
  resetUrl: string;
  requestedAtEatDisplay: string;
  expiresAtEatDisplay: string;
}

function getConfiguredPasswordResetWebhook(): URL | null {
  const rawUrl = process.env.PASSWORD_RESET_WEBHOOK_URL?.trim();
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    const isServerlessHost = Boolean(
      process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME,
    );
    const isLocalDev = process.env.NODE_ENV === 'development' && !isServerlessHost;
    if (parsed.protocol !== 'https:' && !(isLocalDev && parsed.protocol === 'http:')) {
      return null;
    }
    if (isPrivateOrLocalHostname(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Pluggable password reset delivery service (FR-09).
 * Uses PASSWORD_RESET_WEBHOOK_URL when configured for SMS/Email gateway delivery,
 * and falls back cleanly to structured server-terminal output during local testing.
 */
export async function dispatchPasswordResetNotification(
  payload: PasswordResetNotificationPayload,
): Promise<void> {
  const webhookUrl = getConfiguredPasswordResetWebhook();

  if (webhookUrl) {
    const apiKey = process.env.PASSWORD_RESET_API_KEY?.trim();
    const response = await fetch(webhookUrl.toString(), {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(5_000),
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        type: 'password_reset',
        channel: payload.channel,
        recipient: payload.recipient,
        fullName: payload.fullName,
        accountCode: payload.accountCode,
        resetCode: payload.resetCode,
        resetUrl: payload.resetUrl,
        requestedAtEatDisplay: payload.requestedAtEatDisplay,
        expiresAtEatDisplay: payload.expiresAtEatDisplay,
      }),
    });

    if (!response.ok) {
      throw new Error(`Password reset gateway returned HTTP ${response.status}`);
    }
    return;
  }

  // Local development console fallback only — never print reset codes/links in production or serverless logs
  const isServerlessHost = Boolean(
    process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME,
  );
  const isLocalDev = process.env.NODE_ENV === 'development' && !isServerlessHost;

  if (!isLocalDev) {
    console.warn(
      'Password reset webhook is not configured; reset notification could not be dispatched externally.',
    );
    return;
  }

  const border = '====================================================================';
  console.log(`\n${border}`);
  console.log('ENTEBBE CENTRAL GARAGE MANAGEMENT SYSTEM (ECGMS) — PASSWORD RESET INSTRUCTIONS');
  console.log(border);
  console.log(`Customer     : ${payload.fullName}${payload.accountCode ? ` (${payload.accountCode})` : ''}`);
  console.log(`Channel      : ${payload.channel === 'phone' ? 'SMS (Uganda)' : 'Email'}`);
  console.log(`Destination  : ${payload.recipient}`);
  console.log(`Requested At : ${payload.requestedAtEatDisplay}`);
  console.log(`Expires At   : ${payload.expiresAtEatDisplay} (15-minute single-use limit)`);
  console.log(`Reset Code   : ${payload.resetCode}`);
  console.log(`Reset Link   : ${payload.resetUrl}`);
  console.log(`${border}\n`);
}
