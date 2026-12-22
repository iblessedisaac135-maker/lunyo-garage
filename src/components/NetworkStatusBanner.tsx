import { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    let reconnectTimer: number | null = null;

    const handleOffline = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      setShowReconnected(false);
      setIsOnline(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      reconnectTimer = window.setTimeout(() => {
        setShowReconnected(false);
      }, 4_000);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
    };
  }, []);

  if (isOnline && !showReconnected) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed top-16 right-0 left-0 z-40 border-b px-4 py-2.5 text-center text-xs font-medium backdrop-blur-md ${
        isOnline
          ? 'border-emerald-500/35 bg-emerald-950/90 text-emerald-100'
          : 'border-amber-500/40 bg-amber-950/95 text-amber-100'
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-center gap-2">
        {isOnline ? (
          <>
            <Wifi className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span>Your internet connection has been restored.</span>
          </>
        ) : (
          <>
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
            <span>
              You appear to be offline. Changes will not save to the database until your connection
              returns.
            </span>
          </>
        )}
      </div>
    </div>
  );
}
