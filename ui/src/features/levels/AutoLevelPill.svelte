<script lang="ts">
  import { cn } from '../../lib/components/classNames';

  /**
   * Auto level on the status bar, beside the mute: while a capture runs it says
   * so and fills as the playing adds up (a click cancels); otherwise it is a
   * quiet "LEVEL" that sets every module of the current rig and the output
   * now, whatever the auto-level mode — the global level, so it is on the bar
   * whether auto level is on or off.
   */
  interface Props {
    listening: boolean;
    /** 0–1 of the playing a capture needs. */
    progress: number;
    onLevelNow: () => void;
    onCancel: () => void;
  }

  let { listening, progress, onLevelNow, onCancel }: Props = $props();
</script>

<button
  class={cn(
    'relative flex h-[1.35rem] flex-none cursor-pointer items-center gap-[.4rem] overflow-hidden rounded-[.2rem] border-0 px-[.45rem] font-mono text-[calc(var(--footer-font-size)*.82)] leading-normal font-bold tracking-[.06em] [transition:background-color_120ms_ease,color_120ms_ease]',
    listening
      ? 'bg-[color-mix(in_srgb,var(--color-accent)_16%,transparent)] text-accent'
      : 'bg-[color-mix(in_srgb,var(--color-ink)_calc(12%*var(--ink-k)),transparent)] text-[color-mix(in_srgb,var(--color-ink)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-ink)_calc(18%*var(--ink-k)),transparent)]',
  )}
  aria-label={listening
    ? 'Auto level is listening — keep playing. Click to cancel'
    : 'Set the level of every module in this rig — play for a few seconds'}
  onclick={() => (listening ? onCancel() : onLevelNow())}
>
  <span
    class={cn(
      'size-[.4rem] flex-none rounded-full',
      listening ? 'animate-pulse bg-accent' : 'bg-current',
    )}
    aria-hidden="true"
  ></span>
  <span>{listening ? 'PLAY…' : 'LEVEL'}</span>
  {#if listening}
    <span
      class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-accent [transition:transform_120ms_linear]"
      style:transform="scaleX({progress})"
      aria-hidden="true"
    ></span>
  {/if}
</button>
