import net from 'node:net';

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

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower.endsWith('.local')) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (ipVersion === 6) {
    return (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    );
  }
  return false;
}

function getConfiguredPasswordResetWebhook(): URL | null {
  const rawUrl = process.env.PASSWORD_RESET_WEBHOOK_URL?.trim();
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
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

  // Development / Local Terminal Verification Fallback (never exposed in HTTP responses)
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
