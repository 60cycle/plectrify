<script lang="ts">
  import { cn } from '../../lib/components/classNames';

  /**
   * Auto level's pill on the status bar, beside the mute — built like GATE:
   * the click is the on/off, and the rest (levelling the whole rig now, the
   * level bars) waits behind a hover in the panel above.
   *
   * It is also auto level's indicator, so on and off must read apart at a
   * glance: on is an accent tint with a lit dot, off the idle grey with a
   * hollow one. Not GATE's solid glowing fill — auto level is on by default,
   * and a pill that glows all evening is one the eye learns to ignore. While a
   * capture runs it says PLAY… and fills as the playing adds up; a click then
   * cancels that capture rather than switching anything.
   */
  interface Props {
    enabled: boolean;
    listening: boolean;
    /** 0–1 of the playing a capture needs. */
    progress: number;
    onToggle: () => void;
    onCancel: () => void;
  }

  let { enabled, listening, progress, onToggle, onCancel }: Props = $props();

  const label = $derived(
    listening
      ? 'Auto level is listening — keep playing. Click to cancel'
      : enabled
        ? 'Auto level on — click to switch it off'
        : 'Auto level off — click to switch it on',
  );
</script>

<button
  class={cn(
    'relative flex h-[1.35rem] flex-none cursor-pointer items-center gap-[.4rem] overflow-hidden rounded-[.2rem] border-0 px-[.45rem] font-mono text-[calc(var(--footer-font-size)*.82)] leading-normal font-bold tracking-[.06em] [transition:background-color_120ms_ease,color_120ms_ease,box-shadow_120ms_ease]',
    enabled || listening
      ? 'bg-[color:color-mix(in_srgb,var(--color-accent)_18%,transparent)] text-accent shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_40%,transparent)] hover:bg-[color:color-mix(in_srgb,var(--color-accent)_26%,transparent)]'
      : 'bg-[color-mix(in_srgb,var(--color-ink)_calc(12%*var(--ink-k)),transparent)] text-[color-mix(in_srgb,var(--color-ink)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-ink)_calc(18%*var(--ink-k)),transparent)]',
  )}
  aria-pressed={listening ? undefined : enabled}
  aria-label={label}
  onclick={() => (listening ? onCancel() : onToggle())}
>
  <span
    class={cn(
      'size-[.42rem] flex-none rounded-full',
      listening
        ? 'animate-pulse bg-accent'
        : enabled
          ? 'bg-accent shadow-[0_0_5px_var(--color-accent)]'
          : 'shadow-[inset_0_0_0_1.5px_currentColor]',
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
