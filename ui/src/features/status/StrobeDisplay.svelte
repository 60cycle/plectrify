<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { TunerReading } from '../../lib/engine/types';
  import {
    beatHz,
    CENTS_TIME_CONSTANT_SECONDS,
    clampTurnsPerSecond,
    easeRate,
    easeToward,
    rateNeedsChange,
    referenceHz,
    smearAmount,
    STROBE_MULTIPLIERS,
    STROBE_TICK_SECONDS,
    strobeBands,
    type StrobeBand,
  } from './strobe';

  type DetectedReading = Extract<TunerReading, { detected: true }>;

  interface Props {
    /** The held reading, or undefined when nothing is being detected. */
    reading: DetectedReading | undefined;
    /** Whether the reading is currently shown; drives the fade, not the maths. */
    visible: boolean;
    /** 0–100 accent blend, shared with the needle so both readouts agree on
        what "in tune" looks like. */
    tuneMix: number;
    multipliers?: readonly number[];
    /** Larger stripe pitch for the stage overlay; drift maths is unchanged. */
    density?: 'compact' | 'stage';
  }

  let {
    reading,
    visible,
    tuneMix,
    multipliers = STROBE_MULTIPLIERS,
    density = 'compact',
  }: Props = $props();

  /** Target stripes across a lane, and the pixel period that count is allowed to
      produce. Deriving the period from the measured width (rather than fixing it
      in CSS) keeps the stripe count roughly constant at every window size, so the
      pattern stays readable as the bar narrows instead of crowding. */
  const idealPeriodCount = 10;
  const minPeriodPx = $derived(density === 'stage' ? 44 : 18);
  const maxPeriodPx = $derived(density === 'stage' ? 110 : 30);

  /** One period takes this long at a playback rate of 1, which makes an
      animation's playback rate its drift in periods per second. */
  const turnMs = 1000;
  /** Where each animation starts, in whole turns. An endless animation played
      backwards still ends at its beginning, so a flat string needs somewhere to
      come from: this is over a day of drift at full speed. */
  const turnsInHand = 1_000_000;

  let rootEl: HTMLElement | undefined = $state();
  let stripEls: HTMLElement[] = $state([]);

  /** Mirrors of the filtered reading. These are $state because the lane list is
      derived from them; the values they are copied from are deliberately not. */
  let classifiedCents = $state(0);
  let classifiedReference = $state(440);

  // Plain locals, not $state: the tick reads and writes these for itself, and
  // nothing renders from them.
  let targetCents = 0;
  let reference = 440;
  let hasReading = false;
  let smoothedCents = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let previousTime = 0;

  /** One lane's motion: an endless slide over one period, which the browser plays
      by itself, the eased drift it should have, and the drift it was last given
      (both in periods per second). */
  interface Drift {
    slide: Animation;
    rate: number;
    playing: number;
  }

  /** Keyed by the strip itself, so a lane keeps its motion for as long as it is on
      the page, whatever happens to the list around it. */
  const drifts = new WeakMap<HTMLElement, Drift>();

  function driftFor(strip: HTMLElement): Drift {
    const existing = drifts.get(strip);
    if (existing !== undefined) return existing;
    const slide = strip.animate(
      { transform: ['translate3d(0, 0, 0)', 'translate3d(var(--strobe-period), 0, 0)'] },
      { duration: turnMs, iterations: Infinity },
    );
    slide.pause();
    slide.currentTime = turnsInHand * turnMs;
    const created: Drift = { slide, rate: 0, playing: 0 };
    drifts.set(strip, created);
    return created;
  }

  /** Give a lane its speed. Only the speed ever changes, never the position, so
      the pattern cannot jump. In tune it is paused, which holds it dead still
      and costs nothing. */
  function play(drift: Drift) {
    if (!rateNeedsChange(drift.playing, drift.rate)) return;
    const wasStill = drift.playing === 0;
    drift.playing = drift.rate;
    if (drift.rate === 0) {
      drift.slide.pause();
      return;
    }
    drift.slide.updatePlaybackRate(drift.rate);
    if (wasStill) drift.slide.play();
  }

  const lanes = $derived(strobeBands(classifiedCents, classifiedReference, multipliers));

  /** Rate a lane should drift at, or 0 when it would only be showing the
      filter's residual noise. */
  function laneRate(band: StrobeBand, cents: number): number {
    if (!band.usable) return 0;
    return clampTurnsPerSecond(band.multiplier * beatHz(cents, reference));
  }

  /** All lanes share a width, so the first track speaks for them all. Queried
      rather than bound: an effect that reads `boundEls[0]` while the array is
      still empty never picks up the dependency, so it would bail once at mount
      and leave the period stuck at its CSS default. */
  function measurePeriod() {
    const root = rootEl;
    const track = root?.querySelector('.lane-track');
    if (root === undefined || track === null || track === undefined) return;
    const width = track.getBoundingClientRect().width;
    if (width <= 0) return;
    const periodPx = Math.max(minPeriodPx, Math.min(maxPeriodPx, width / idealPeriodCount));
    root.style.setProperty('--strobe-period', `${periodPx}px`);
  }

  function tick() {
    const now = performance.now();
    const deltaSeconds = (now - previousTime) / 1000;
    previousTime = now;

    // Filtering the cents rather than the beat frequency keeps the quantity
    // note-relative, so a note change moves the reference without kicking the
    // filter. Far longer than the needle's 85 ms — see strobe.ts. With no
    // reading the target is zero, so a dropout glides the pattern to a stop
    // instead of leaving it drifting on a value nothing is confirming.
    smoothedCents = easeToward(
      smoothedCents,
      hasReading ? targetCents : 0,
      deltaSeconds,
      CENTS_TIME_CONSTANT_SECONDS,
    );

    let moving = false;
    for (const [index, band] of lanes.entries()) {
      const strip = stripEls[index];
      if (!strip) continue;
      const drift = driftFor(strip);
      drift.rate = easeRate(drift.rate, laneRate(band, smoothedCents), deltaSeconds);
      if (drift.rate !== 0) moving = true;
      play(drift);
      // Each lane smears at its own rate — ×16 is twice as fast as ×8 and loses
      // its edges twice as soon.
      strip.style.setProperty('--strobe-smear', smearAmount(drift.rate).toFixed(2));
    }

    // Re-pick which lane is worth looking at.
    classifiedCents = smoothedCents;
    classifiedReference = reference;

    if (!moving && !hasReading) stop();
  }

  function start() {
    if (timer !== undefined) return;
    previousTime = performance.now();
    timer = setInterval(tick, STROBE_TICK_SECONDS * 1000);
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
  }

  // Effect: feeds the tick's plain locals (kept out of reactivity on purpose,
  // see above) and wakes its timer. Not $derived: the tick needs the last
  // reference after the reading drops.
  $effect(() => {
    const current = reading;
    hasReading = current !== undefined && visible;
    if (current !== undefined) {
      targetCents = current.cents;
      reference = referenceHz(current.midiNote);
    }
    // A fresh reading is the one thing that has to be able to wake a stopped
    // timer, since nothing else is running to notice it.
    if (hasReading) start();
  });

  /** Attached to the root span below. ResizeObserver reports the current size
      on observe, so this covers both the first measurement and every later
      window change. `bind:this` stays for the rest of the component, which
      reads the element outside any effect. */
  function watchWidth(root: Element) {
    const observer = new ResizeObserver(measurePeriod);
    observer.observe(root);
    return () => observer.disconnect();
  }

  onDestroy(stop);
</script>

<!-- One flush stack of lanes, coarsest on top. Each lane is a clipping track
     holding an over-wide strip; the strip overhangs by a full period on both
     sides, so starting the slide over after one period is seamless in either
     direction and needs no second copy.

     Spans rather than divs throughout: this is rendered inside the status bar's
     tuner <button>, whose content model only allows phrasing content. Every box
     sets its own display, so the tag choice costs nothing.

     The strip is moved with `transform`, never `background-position`. That is
     load-bearing, not stylistic: background-position is not compositor-animated
     in Chromium, so it repaints the element every frame, and with it the
     status bar around it. A transform on a promoted layer costs no
     layout and no paint, and interpolates at sub-pixel precision.

     And it is moved by an animation, never by writing the transform from script:
     that costs no layout or paint either, but Chromium sorts every layer on the
     page again for each write, sixty times a second for as long as a note
     sounded (issue #184).

     style: directive rather than a whole style attribute, because the resize
     observer writes --strobe-period to this same element; rewriting the attribute
     on every tuneMix change would silently clobber it. -->
<span
  class="strobe flex h-full w-full min-w-0 flex-col overflow-hidden rounded-xs [--strobe-period:24px]"
  bind:this={rootEl}
  {@attach watchWidth}
  style:--tune-mix={`${tuneMix}%`}
>
  {#each lanes as band, index (band.multiplier)}
    <!-- A lane that could only be showing residual noise is dimmed right down
         rather than drifting convincingly at nothing. -->
    <span
      class={[
        'lane flex min-h-0 min-w-0 flex-1 items-stretch transition-opacity duration-160 motion-reduce:transition-none',
        !visible
          ? 'opacity-100'
          : band.primary
            ? 'opacity-100'
            : band.usable
              ? 'opacity-62'
              : 'opacity-30',
      ]}
    >
      <span class="lane-track relative min-w-0 flex-1 overflow-hidden">
        <span
          class={[
            'lane-strip opacity-100 transition-opacity duration-150 motion-reduce:transition-none',
            !visible && 'opacity-12',
            !band.usable && '[will-change:auto]',
          ]}
          bind:this={stripEls[index]}
        ></span>
      </span>
    </span>
  {/each}
</span>

<style>
  /* --strobe-period is the stripe pitch in px, written by the resize observer;
     it is also exactly how far the strip is translated per turn. Because the
     stripes are upright, the gradient's period and the horizontal period are the
     same number — so the wrap is seamless by construction.

     Bars borrow the needle dot's colour expression, so both readouts light up
     with the same accent at the same cent. */
  .strobe {
    --strobe-bar: color-mix(
      in srgb,
      color-mix(in srgb, var(--color-ink) 68%, transparent),
      var(--color-accent) var(--tune-mix)
    );
  }

  /* A hairline keeps the rows separable without opening a gap. Drawn as an inset
     shadow, not a border: a border would sit inside the flexed box and make the
     row carrying it a pixel taller than its neighbour. */
  .lane + .lane .lane-track {
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-void) 55%, transparent);
  }

  /* One bar per period, slightly narrower than its gap so bar and gap never read
     as interchangeable. --strobe-edge softens both stops as the lane speeds up,
     standing in for a real strobe's optical blur; capped well inside the gap so
     the stops can never cross and invert the pattern. */
  .lane-strip {
    --strobe-smear: 0;
    --strobe-edge: calc(var(--strobe-period) * 0.09 * var(--strobe-smear));
    position: absolute;
    inset: 0 calc(-1 * var(--strobe-period));
    will-change: transform;
    background-image: repeating-linear-gradient(
      to right,
      var(--strobe-bar) 0,
      var(--strobe-bar) calc(var(--strobe-period) * 0.44 - var(--strobe-edge)),
      transparent calc(var(--strobe-period) * 0.44 + var(--strobe-edge)),
      transparent var(--strobe-period)
    );
  }
  /* The track is transparent, so the bars sit on whatever surface hosts the
     display; on light that surface is far closer to the bar colour, so the bars
     are pushed harder toward ink to hold their contrast. */
  :global(:root[data-theme='light']) .strobe {
    --strobe-bar: color-mix(
      in srgb,
      color-mix(in srgb, var(--color-ink) 78%, transparent),
      var(--color-accent) var(--tune-mix)
    );
  }
  :global(:root[data-theme='light']) .lane + .lane .lane-track {
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-ink) 18%, transparent);
  }
</style>
