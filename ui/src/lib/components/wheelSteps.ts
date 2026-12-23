/** Travel that makes one step, in pixels. Under one notch of any wheel, so a
    notch always moves; well over one event of a trackpad, which sends dozens of
    small ones for a single swipe. */
const PIXELS_PER_STEP = 30;
const PIXELS_PER_LINE = 16;

type WheelTravel = Pick<WheelEvent, 'deltaY' | 'deltaMode'>;

/**
 * Turns wheel events into single steps through a list of choices: 1 for the
 * next one (wheel down), -1 for the one before, 0 while a trackpad has not
 * travelled far enough. One event is never more than one step, so a fast wheel
 * cannot skip a choice, and turning round starts the count again.
 */
export function createWheelSteps(): (event: WheelTravel) => -1 | 0 | 1 {
  let travelled = 0;
  return ({ deltaY, deltaMode }) => {
    // 0 is pixels; lines and pages are both coarse enough to count per line.
    const delta = deltaMode === 0 ? deltaY : deltaY * PIXELS_PER_LINE;
    if (Math.sign(delta) !== Math.sign(travelled)) travelled = 0;
    travelled += delta;
    if (Math.abs(travelled) < PIXELS_PER_STEP) return 0;
    const step = travelled > 0 ? 1 : -1;
    travelled = 0;
    return step;
  };
}
