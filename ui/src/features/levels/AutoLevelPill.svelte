<script lang="ts">
  import { cn } from '../../lib/components/classNames';

  /**
   * LEVEL on the status bar, beside the mute. The click levels the whole rig
   * now — the action a player reaches for; auto level's on/off is a
   * preference set once, so it waits in the slideout behind a hover, with the
   * level bars.
   *
   * The label is the verb — LEVEL RIG says what the click does — and a small
   * tag after it is auto level's state, AUTO in the accent or a muted OFF. The
   * pill itself stays the idle grey: auto level may be on all evening, and a pill
   * tinted all evening is one the eye learns to ignore; the tag is enough.
   * While a capture runs the whole pill turns accent, says KEEP PLAYING… and
   * fills as the playing adds up; a click then cancels it. It never changes
   * width doing so (see the markup). Chosen from five
   * variations (split pill, meter icon, two lines, separate lamp).
   */
  interface Props {
    enabled: boolean;
    listening: boolean;
    /** 0–1 of the playing a capture needs. */
    progress: number;
    onLevelNow: () => void;
    onCancel: () => void;
  }

  let { enabled, listening, progress, onLevelNow, onCancel }: Props = $props();

  const label = $derived(
    listening
      ? 'Auto level is listening — keep playing. Click to cancel'
      : `Level the whole rig now — play for a few seconds. Auto level is ${enabled ? 'on' : 'off'}`,
  );
</script>

<button
  class={cn(
    'relative flex h-[1.35rem] flex-none cursor-pointer items-center gap-[.4rem] overflow-hidden rounded-[.2rem] border-0 px-[.45rem] font-mono text-[calc(var(--footer-font-size)*.82)] leading-normal font-bold tracking-[.06em] whitespace-nowrap [transition:background-color_120ms_ease,color_120ms_ease]',
    listening
      ? 'bg-[color:color-mix(in_srgb,var(--color-accent)_18%,transparent)] text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_40%,transparent)]'
      : 'bg-[color-mix(in_srgb,var(--color-ink)_calc(12%*var(--ink-k)),transparent)] text-[color-mix(in_srgb,var(--color-ink)_80%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-ink)_calc(18%*var(--ink-k)),transparent)]',
  )}
  aria-label={label}
  onclick={() => (listening ? onCancel() : onLevelNow())}
>
  <!-- Both faces share one grid cell and the hidden one keeps its room, so
       the pill is as wide as the wider face either way: switching to KEEP
       PLAYING… (or the tag between AUTO and OFF) must not shift MUTE and the
       OUT meter along the bar. -->
  <span class="grid">
    <span class={cn('text-center [grid-area:1/1]', !listening && 'invisible')}>KEEP PLAYING…</span>
    <span class={cn('flex items-center gap-[.4rem] [grid-area:1/1]', listening && 'invisible')}>
      <span>LEVEL RIG</span>
      <span
        class={cn(
          'grid rounded-[.15rem] px-[.25rem] py-[.05rem] text-[.85em] leading-none',
          enabled
            ? 'bg-[color:color-mix(in_srgb,var(--color-accent)_20%,transparent)] text-accent'
            : 'bg-[color-mix(in_srgb,var(--color-ink)_calc(10%*var(--ink-k)),transparent)] text-[color-mix(in_srgb,var(--color-ink)_50%,transparent)]',
        )}
        aria-hidden="true"
      >
        <span class={cn('text-center [grid-area:1/1]', !enabled && 'invisible')}>AUTO</span>
        <span class={cn('text-center [grid-area:1/1]', enabled && 'invisible')}>OFF</span>
      </span>
    </span>
  </span>
  {#if listening}
    <span
      class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-accent [transition:transform_120ms_linear]"
      style:transform="scaleX({progress})"
      aria-hidden="true"
    ></span>
  {/if}
</button>
