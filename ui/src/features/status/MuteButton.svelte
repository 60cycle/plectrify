<script lang="ts">
  import { cn } from '../../lib/components/classNames';

  /**
   * The output's master mute, as one pill beside the OUT meter. Always visible,
   * because a way to silence the rig is not something to go looking for — it is
   * the control a player reaches for with a room listening. Amber while muted;
   * its footswitch mapping lives in the panel above this button.
   */
  interface Props {
    /** The user's own mute. */
    muted: boolean;
    onToggle: () => void;
  }

  let { muted, onToggle }: Props = $props();
</script>

<button
  class={cn(
    'w-10 flex-none cursor-pointer rounded-[.2rem] border-0 py-[.2rem] text-center font-mono text-[calc(var(--footer-font-size)*.82)] leading-normal font-bold tracking-[.03em] [transition:background-color_120ms_ease,color_120ms_ease,opacity_120ms_ease]',
    muted
      ? 'bg-hot text-void shadow-[0_0_7px_color-mix(in_srgb,var(--color-hot)_calc(40%*var(--glow-k)),transparent)] hover:bg-[color:color-mix(in_srgb,var(--color-hot)_82%,var(--color-ink))]'
      : 'bg-[color-mix(in_srgb,var(--color-ink)_calc(12%*var(--ink-k)),transparent)] text-[color-mix(in_srgb,var(--color-ink)_55%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-ink)_calc(18%*var(--ink-k)),transparent)]',
  )}
  aria-pressed={muted}
  aria-label="Mute output"
  onclick={onToggle}>MUTE</button
>
