export interface ApiFetchOptions extends RequestInit {
  /** Request timeout per attempt in milliseconds (default: 14000ms) */
  timeoutMs?: number;
  /** Retry once on transient network errors or 502/503/504 (safe for GET/HEAD/login) */
  retryOnTransient?: boolean;
  /** Retry once ONLY when backend explicitly returns 503 DATABASE_TEMPORARILY_UNAVAILABLE */
  retryOnDbWakeup?: boolean;
}

export interface ApiFetchResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  networkError: boolean;
  errorMessage: string | null;
}

let lastWarmupAtMs = 0;
let warmupInFlight: Promise<void> | null = null;

/**
 * Passively wakes up Vercel Serverless and Neon PostgreSQL when a user opens
 * an auth or booking form so the database is ready before they click Submit.
 */
export function warmApiDatabase(): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return;
  }

  const now = Date.now();
  if (warmupInFlight || now - lastWarmupAtMs < 90_000) {
    return;
  }

  lastWarmupAtMs = now;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), 9_000) : null;

  warmupInFlight = fetch('/api/health', {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store',
    signal: controller?.signal,
  })
    .then(() => undefined)
    .catch(() => {
      // Allow a retry sooner if the passive warm-up ping failed
      lastWarmupAtMs = 0;
    })
    .finally(() => {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      warmupInFlight = null;
    });
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getTransientGatewayMessage(status: number): string | null {
  if (status === 502 || status === 503 || status === 504) {
    return 'The Entebbe Central Garage server is waking up. Please wait a moment and try again.';
  }
  return null;
}

export async function apiFetchJson<T = Record<string, unknown>>(
  url: string,
  options: ApiFetchOptions = {},
): Promise<ApiFetchResult<T>> {
  const {
    timeoutMs = 14_000,
    retryOnTransient,
    retryOnDbWakeup = false,
    headers,
    ...rest
  } = options;

  const method = (rest.method || 'GET').toUpperCase();
  const isSafeMethod = method === 'GET' || method === 'HEAD';
  const allowFullTransientRetry = retryOnTransient ?? isSafeMethod;
  const maxAttempts = allowFullTransientRetry || retryOnDbWakeup ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), timeoutMs)
        : null;

    try {
      const response = await fetch(url, {
        credentials: 'include',
        ...rest,
        method,
        headers,
        signal: rest.signal ?? controller?.signal,
      });

      const parsed = (await response.json().catch(() => ({}))) as T & {
        error?: unknown;
        code?: unknown;
      };

      const isDbWakeup503 =
        response.status === 503 && parsed?.code === 'DATABASE_TEMPORARILY_UNAVAILABLE';
      const isTransientStatus =
        response.status === 502 || response.status === 503 || response.status === 504;

      if (attempt < maxAttempts) {
        if (
          (allowFullTransientRetry && isTransientStatus && parsed?.code !== 'DATABASE_NOT_CONFIGURED') ||
          (retryOnDbWakeup && isDbWakeup503)
        ) {
          await waitMs(750);
          continue;
        }
      }

      const errorMessage =
        typeof parsed?.error === 'string'
          ? parsed.error
          : response.ok
            ? null
            : getTransientGatewayMessage(response.status);

      return {
        ok: response.ok,
        status: response.status,
        data: parsed,
        networkError: false,
        errorMessage,
      };
    } catch {
      if (attempt < maxAttempts && allowFullTransientRetry) {
        await waitMs(750);
        continue;
      }

      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      return {
        ok: false,
        status: 0,
        data: {} as T,
        networkError: true,
        errorMessage: isOffline
          ? 'Your internet connection appears offline. Please reconnect and try again.'
          : 'Could not reach the Entebbe Central Garage server. Please check your connection and try again.',
      };
    } finally {
      if (timer !== null && typeof window !== 'undefined') {
        window.clearTimeout(timer);
      }
    }
  }

  return {
    ok: false,
    status: 0,
    data: {} as T,
    networkError: true,
    errorMessage:
      'Could not reach the Entebbe Central Garage server. Please check your connection and try again.',
  };
}
