import { describe, expect, it } from 'vitest';
import { nextTuneMix, tuneMixFor } from './tuneMix';

/** What is on screen after each of a run of readings. */
const show = (from: number, readings: number[]) => {
  const shown = [from];
  for (const cents of readings) shown.push(nextTuneMix(shown[shown.length - 1], cents));
  return shown.slice(1);
};

describe('tuneMixFor', () => {
  it('is off from 3 cents out and full within 1', () => {
    for (const cents of [3, 4, 50]) expect(tuneMixFor(cents)).toBe(0);
    for (const cents of [1, 0.4, 0]) expect(tuneMixFor(cents)).toBe(100);
    expect(tuneMixFor(2)).toBe(50);
  });

  it('treats sharp and flat alike', () => {
    for (const cents of [0.5, 1.7, 2.4, 9]) expect(tuneMixFor(-cents)).toBe(tuneMixFor(cents));
  });
});

describe('nextTuneMix', () => {
  it('reaches full accent in tune, and none off pitch, and then stays put', () => {
    expect(show(0, Array<number>(10).fill(0)).slice(-3)).toEqual([100, 100, 100]);
    expect(show(100, Array<number>(10).fill(20)).slice(-3)).toEqual([0, 0, 0]);
  });

  it('is most of the way there within three readings', () => {
    expect(show(0, [0, 0, 0])[2]).toBeGreaterThan(85);
  });

  it('never overshoots or turns back on the way', () => {
    const shown = show(0, Array<number>(10).fill(2));
    for (let i = 1; i < shown.length; i += 1) {
      expect(shown[i]).toBeGreaterThanOrEqual(shown[i - 1]);
      expect(shown[i]).toBeLessThanOrEqual(50);
    }
  });

  // The point of easing it: a reading that wobbles around 2 cents swings the plain
  // mix by 30 points each time.
  it('at least halves the swing of a wobbling reading', () => {
    const shown = show(
      50,
      Array.from({ length: 20 }, (_, i) => (i % 2 ? 1.7 : 2.3)),
    ).slice(-6);
    expect(Math.max(...shown) - Math.min(...shown)).toBeLessThanOrEqual(15);
  });
});
