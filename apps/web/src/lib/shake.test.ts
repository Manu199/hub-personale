import { describe, expect, it } from 'vitest';
import { createShakeDetector, readMotion, type Acceleration } from './shake';

const still: Acceleration = { x: 0.1, y: -0.2, z: 0.1 };
const jolt = (strength: number): Acceleration => ({ x: strength, y: 0, z: 0 });

/** Feeds samples 16 ms apart (≈60 Hz) starting at `start`; returns the times a shake fired. */
function feed(
  detect: ReturnType<typeof createShakeDetector>,
  samples: Acceleration[],
  start = 0,
  includesGravity = false,
): number[] {
  const fired: number[] = [];
  samples.forEach((sample, index) => {
    const time = start + index * 16;
    if (detect(sample, includesGravity, time)) fired.push(time);
  });
  return fired;
}

/** A back-and-forth shake: strong peaks in alternate directions with calm in between. */
function shake(peaks: number, strength = 20): Acceleration[] {
  const samples: Acceleration[] = [];
  for (let peak = 0; peak < peaks; peak++) {
    const sign = peak % 2 === 0 ? 1 : -1;
    samples.push(jolt(sign * strength), jolt(sign * strength), still, still, still);
  }
  return samples;
}

describe('shake detector', () => {
  it('fires once on a real shake', () => {
    const detect = createShakeDetector();
    expect(feed(detect, [still, still, ...shake(3), still])).toHaveLength(1);
  });

  it('ignores a single bump and gentle movement', () => {
    const detect = createShakeDetector();
    expect(feed(detect, [still, ...shake(1), ...Array<Acceleration>(30).fill(still)])).toEqual([]);
    // Walking: repeated peaks, but under the threshold.
    expect(feed(detect, shake(12, 6), 2000)).toEqual([]);
  });

  it('needs the jolts close together', () => {
    const detect = createShakeDetector({ windowMs: 1000 });
    const slow = [...shake(1), ...Array<Acceleration>(40).fill(still)];
    // Three single jolts, each about 0.7 s apart: never three inside one second.
    expect(feed(detect, [...slow, ...slow, ...slow])).toEqual([]);
  });

  it('counts a long push as one jolt', () => {
    const detect = createShakeDetector();
    expect(feed(detect, Array<Acceleration>(60).fill(jolt(25)))).toEqual([]);
  });

  it('debounces: a long shake toggles once, a second shake after a pause toggles again', () => {
    const detect = createShakeDetector({ cooldownMs: 1000 });
    const long = feed(detect, shake(8));
    expect(long).toHaveLength(1);
    const again = feed(detect, shake(3), 3000);
    expect(again).toHaveLength(1);
  });

  it('uses acceleration with gravity by removing 1 g', () => {
    const detect = createShakeDetector();
    const resting: Acceleration = { x: 0, y: 0, z: 9.81 };
    // A phone lying still reads 9.81 on z: not a shake, however long.
    expect(feed(detect, Array<Acceleration>(60).fill(resting), 0, true)).toEqual([]);
    const shaking: Acceleration[] = [];
    for (let peak = 0; peak < 3; peak++) {
      const sign = peak % 2 === 0 ? 1 : -1;
      shaking.push({ x: sign * 22, y: 0, z: 9.81 }, resting, resting, resting);
    }
    expect(feed(detect, shaking, 2000, true)).toHaveLength(1);
  });

  it('skips samples without data', () => {
    const detect = createShakeDetector();
    expect(feed(detect, Array<Acceleration>(20).fill({ x: null, y: null, z: null }))).toEqual([]);
  });
});

describe('readMotion', () => {
  const event = (
    acceleration: Acceleration | null,
    accelerationIncludingGravity: Acceleration | null,
  ) => ({ acceleration, accelerationIncludingGravity }) as unknown as DeviceMotionEvent;

  it('prefers acceleration without gravity', () => {
    expect(readMotion(event({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 12 }))).toEqual({
      acceleration: { x: 1, y: 2, z: 3 },
      includesGravity: false,
    });
  });

  it('falls back to acceleration with gravity, or nothing', () => {
    expect(readMotion(event({ x: null, y: null, z: null }, { x: 0, y: 0, z: 9.8 }))).toEqual({
      acceleration: { x: 0, y: 0, z: 9.8 },
      includesGravity: true,
    });
    expect(readMotion(event(null, null))).toBeNull();
  });
});
