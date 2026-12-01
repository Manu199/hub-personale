import { useCallback, useSyncExternalStore } from 'react';

/** The wall clock, in whole seconds: an external value that React re-reads on every tick. */
function currentSecond(): number {
  return Math.floor(Date.now() / 1000);
}

const noSubscription = () => () => undefined;

/**
 * Seconds left until `deadline` (ms timestamp), re-rendering every second while it runs;
 * 0 when there is none or it has passed. Used for "riprova tra 14:59" after a lockout.
 */
export function useCountdown(deadline: number | null): number {
  const subscribe = useCallback((onTick: () => void) => {
    const timer = setInterval(onTick, 1000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const second = useSyncExternalStore(
    deadline === null ? noSubscription : subscribe,
    currentSecond,
    currentSecond,
  );
  if (deadline === null) return 0;
  return Math.max(0, Math.ceil(deadline / 1000) - second);
}

/** 905 → "15:05", 3725 → "1:02:05". */
export function formatCountdown(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(hours > 0 ? 2 : 1, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${String(hours)}:${mm}:${ss}` : `${mm}:${ss}`;
}
