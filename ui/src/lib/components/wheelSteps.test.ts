import { describe, expect, it } from 'vitest';
import { createWheelSteps } from './wheelSteps';

const pixels = (deltaY: number) => ({ deltaY, deltaMode: 0 });

describe('createWheelSteps', () => {
  it('moves one choice per notch, however far the notch goes', () => {
    const step = createWheelSteps();
    expect([100, 120, 480, -100].map((delta) => step(pixels(delta)))).toEqual([1, 1, 1, -1]);
    expect(step({ deltaY: 3, deltaMode: 1 })).toBe(1);
  });

  it('adds up a trackpad’s small moves', () => {
    const step = createWheelSteps();
    expect(Array.from({ length: 8 }, () => step(pixels(8)))).toEqual([0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('starts again when the direction turns, and ignores a sideways scroll', () => {
    const step = createWheelSteps();
    expect(step(pixels(25))).toBe(0);
    expect(step(pixels(-10))).toBe(0);
    expect(step(pixels(-20))).toBe(-1);
    expect(step(pixels(0))).toBe(0);
  });
});
