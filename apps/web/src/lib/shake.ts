import { useSyncExternalStore } from 'react';

/** Standard gravity, m/s². */
const GRAVITY = 9.81;

export interface Acceleration {
  x: number | null;
  y: number | null;
  z: number | null;
}

export interface ShakeOptions {
  /** Acceleration (without gravity, m/s²) that counts as a jolt. */
  threshold?: number;
  /** Jolts needed inside `windowMs` to call it a shake (a back-and-forth gives two). */
  jolts?: number;
  windowMs?: number;
  /** After a shake, further shakes are ignored for this long (debounce). */
  cooldownMs?: number;
}

export const SHAKE_DEFAULTS = {
  threshold: 14,
  jolts: 3,
  windowMs: 1000,
  cooldownMs: 1000,
} as const satisfies Required<ShakeOptions>;

/**
 * Turns a stream of accelerometer samples into "shake" events. A jolt is a rising edge above the
 * threshold (with hysteresis, so one long push counts once); a shake is several jolts close
 * together, which walking, a bump or putting the phone down do not produce.
 * Returns a function to call for each sample: it answers true when the sample completes a shake.
 */
export function createShakeDetector(options: ShakeOptions = {}) {
  const { threshold, jolts, windowMs, cooldownMs } = { ...SHAKE_DEFAULTS, ...options };
  let above = false;
  let joltTimes: number[] = [];
  let lastShake = Number.NEGATIVE_INFINITY;

  return (acceleration: Acceleration, includesGravity: boolean, time: number): boolean => {
    const { x, y, z } = acceleration;
    if (x === null || y === null || z === null) return false;
    const magnitude = Math.hypot(x, y, z);
    const strength = includesGravity ? Math.abs(magnitude - GRAVITY) : magnitude;

    if (above) {
      if (strength < threshold / 2) above = false;
      return false;
    }
    if (strength < threshold) return false;
    above = true;
    if (time - lastShake < cooldownMs) return false;
    joltTimes = [...joltTimes.filter((at) => time - at <= windowMs), time];
    if (joltTimes.length < jolts) return false;
    joltTimes = [];
    lastShake = time;
    return true;
  };
}

/** The useful part of a `devicemotion` event: acceleration without gravity when the device has it. */
export function readMotion(event: DeviceMotionEvent): {
  acceleration: Acceleration;
  includesGravity: boolean;
} | null {
  const complete = (value: Acceleration | null): value is Acceleration =>
    value !== null && [value.x, value.y, value.z].every((axis) => axis !== null);
  if (complete(event.acceleration)) {
    return { acceleration: event.acceleration, includesGravity: false };
  }
  if (complete(event.accelerationIncludingGravity)) {
    return { acceleration: event.accelerationIncludingGravity, includesGravity: true };
  }
  return null;
}

// --- Browser support and permission --------------------------------------------------------

type PermissionAnswer = 'granted' | 'denied';
interface MotionEventWithPermission {
  requestPermission?: () => Promise<PermissionAnswer>;
}

export type ShakeSupport = 'unsupported' | 'insecure' | 'needs-permission' | 'available';

export function shakeSupport(): ShakeSupport {
  if (typeof window === 'undefined' || typeof window.DeviceMotionEvent === 'undefined') {
    return 'unsupported';
  }
  // Browsers only give motion data to HTTPS pages (and localhost).
  if (!window.isSecureContext) return 'insecure';
  const motion = window.DeviceMotionEvent as unknown as MotionEventWithPermission;
  return typeof motion.requestPermission === 'function' ? 'needs-permission' : 'available';
}

/**
 * What is known about the motion sensor in this page: `granted`/`denied` answer iOS's question,
 * `receiving` means real data arrived (so shaking works here).
 */
export type MotionStatus = 'unknown' | 'granted' | 'denied' | 'receiving';

let motionStatus: MotionStatus = 'unknown';
const statusListeners = new Set<() => void>();

export function setMotionStatus(next: MotionStatus) {
  // Once data arrived, a later "granted" adds nothing.
  if (next === motionStatus || (next === 'granted' && motionStatus === 'receiving')) return;
  motionStatus = next;
  for (const listener of statusListeners) listener();
}

export function getMotionStatus(): MotionStatus {
  return motionStatus;
}

export function useMotionStatus(): MotionStatus {
  return useSyncExternalStore(
    (listener) => {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    getMotionStatus,
    getMotionStatus,
  );
}

/**
 * Asks for the motion sensor where the browser wants a permission (iOS Safari). Must run inside
 * a user gesture (a tap). Browsers that do not ask answer `granted` straight away.
 */
export async function requestMotionPermission(): Promise<PermissionAnswer> {
  const support = shakeSupport();
  if (support === 'unsupported' || support === 'insecure') return 'denied';
  if (support === 'available') {
    setMotionStatus('granted');
    return 'granted';
  }
  const motion = window.DeviceMotionEvent as unknown as Required<MotionEventWithPermission>;
  try {
    const answer = await motion.requestPermission();
    setMotionStatus(answer);
    return answer;
  } catch {
    // Called outside a gesture or refused by the browser.
    setMotionStatus('denied');
    return 'denied';
  }
}
