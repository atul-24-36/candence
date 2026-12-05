import { useCallback, useEffect, useRef, useState } from 'react';

interface UseWakeLockResult {
  isWakeLockSupported: boolean;
  keepAwakeEnabled: boolean;
  isWakeLockActive: boolean;
  toggleKeepAwake: () => Promise<boolean>;
}

export function useWakeLock(hasAudio: boolean): UseWakeLockResult {
  const isWakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(false);
  const [isWakeLockActive, setIsWakeLockActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    setIsWakeLockActive(false);
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore already-released sentinel
      }
    }
  }, []);

  const acquireWakeLock = useCallback(async (): Promise<boolean> => {
    if (!isWakeLockSupported) return false;
    try {
      if (sentinelRef.current && !sentinelRef.current.released) {
        setIsWakeLockActive(true);
        return true;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      setIsWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
          setIsWakeLockActive(false);
        }
      });
      return true;
    } catch {
      setIsWakeLockActive(false);
      return false;
    }
  }, [isWakeLockSupported]);

  const toggleKeepAwake = useCallback(async (): Promise<boolean> => {
    if (!isWakeLockSupported) return false;
    if (keepAwakeEnabled) {
      setKeepAwakeEnabled(false);
      await releaseWakeLock();
      return false;
    } else {
      const ok = await acquireWakeLock();
      setKeepAwakeEnabled(ok);
      return ok;
    }
  }, [isWakeLockSupported, keepAwakeEnabled, acquireWakeLock, releaseWakeLock]);

  // Re-acquire screen wake lock automatically when returning to foreground
  useEffect(() => {
    if (!keepAwakeEnabled || !hasAudio) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [keepAwakeEnabled, hasAudio, acquireWakeLock]);

  // Release on unmount
  useEffect(() => {
    return () => {
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  return {
    isWakeLockSupported,
    keepAwakeEnabled,
    isWakeLockActive,
    toggleKeepAwake,
  };
}
