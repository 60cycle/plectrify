/** How much of the accent colour the tuner wears: the one in-tune signal that the
 * note, the needle, the strobe's bars and the cents all share.
 *
 * It is eased here, once per reading, and never by a CSS transition on the things
 * that wear it. Near pitch every reading gives a new mix, so a transition starts
 * again before it has ended, and a colour cannot be animated by the compositor:
 * the page was painted again on every frame for as long as a note was almost in
 * tune (issue #186). One element still fading is enough to bring that back.
 */

/** Cents off at which the accent starts to show, and at which it is complete. */
const MIX_FROM_CENTS = 3;
const MIX_FULL_CENTS = 1;

/** How far each reading moves the shown mix toward its own. Half of the way takes
    the jumpiness out of the detector's scatter, which near pitch is worth tens of
    percent, and still lights up within about a fifth of a second. */
const MIX_SHARE_PER_READING = 0.5;

/** The mix for a pitch `cents` off, in percent. */
export function tuneMixFor(cents: number): number {
  const share = (MIX_FROM_CENTS - Math.abs(cents)) / (MIX_FROM_CENTS - MIX_FULL_CENTS);
  return Math.max(0, Math.min(1, share)) * 100;
}

/** The mix to show after a reading `cents` off, when `shown` is on screen. Lands
    on the target once it is within a percent, so a steady note stops changing. */
export function nextTuneMix(shown: number, cents: number): number {
  const target = tuneMixFor(cents);
  const next = shown + (target - shown) * MIX_SHARE_PER_READING;
  return Math.abs(target - next) < 1 ? target : next;
}
