<script lang="ts">
  import { EqualizerIcon } from 'phosphor-svelte';
  import Button from '../../lib/components/Button.svelte';
  import SegmentedControl from '../../lib/components/SegmentedControl.svelte';
  import StatusSlideout from '../status/StatusSlideout.svelte';

  /**
   * The LEVEL pill's slideout, built like the gate's: the pill is auto level's
   * on/off, and this panel says what that means and holds the rest — the
   * one-off "level the whole rig now" and the level bars. Each control comes
   * with one plain sentence; the headline is the whole idea in a glance.
   */
  interface Props {
    /** The automatic pass after a chain change: on or off. */
    autoLevel: boolean;
    onAutoLevel: (on: boolean) => void;
    /** Gain-stage the whole rig now (a capture, then one change and an Undo). */
    onLevelNow: () => void;
    /** Every card's level bar shown at all times, not only on hover. */
    showAll: boolean;
    onShowAll: (on: boolean) => void;
    /** The output limiter is this host's (standalone only). */
    limiter: boolean;
  }

  let { autoLevel, onAutoLevel, onLevelNow, showAll, onShowAll, limiter }: Props = $props();

  const onOff = [
    { value: true, label: 'On' },
    { value: false, label: 'Off' },
  ];
  const row = 'flex items-center justify-between gap-3 py-[.1rem] pr-[.1rem] pl-[.35rem]';
  const name = 'text-[color:color-mix(in_srgb,var(--color-ink)_80%,transparent)]';
  const hint =
    'max-w-full px-[.35rem] pb-[.15rem] font-sans text-[.68rem] leading-[1.4] text-muted';
</script>

<StatusSlideout class="w-[20rem]">
  <p
    class="max-w-full px-[.35rem] pt-[.1rem] pb-[.2rem] font-sans text-[.75rem] leading-[1.35] font-semibold text-[color:color-mix(in_srgb,var(--color-ink)_85%,transparent)]"
  >
    Keeps every module at a healthy volume, measured while you play.
  </p>

  <!-- The pill's own switch, repeated here so the panel reads whole. -->
  <div class={row}>
    <span class={name}>Auto level</span>
    <SegmentedControl label="Auto level" value={autoLevel} options={onOff} onSelect={onAutoLevel} />
  </div>
  <p class={hint}>
    When you add, remove or move a module, it listens the next time you play and turns down any
    module that clips. Nothing else changes.
  </p>

  <div
    class="my-[.2rem] h-px bg-[color:color-mix(in_srgb,var(--color-ink)_calc(10%*var(--ink-k)),transparent)]"
  ></div>

  <div class="px-[.35rem] pt-[.1rem]">
    <Button size="sm" tone="accent" onclick={onLevelNow}>
      <EqualizerIcon size={14} aria-hidden="true" />
      Level the whole rig now
    </Button>
  </div>
  <p class={[hint, 'pt-[.25rem]']}>
    Play for a few seconds: quiet modules come up, ones that are too loud come down, boosts keep
    their push, and the output is set to a comfortable level. You can undo it.
  </p>

  <div
    class="my-[.2rem] h-px bg-[color:color-mix(in_srgb,var(--color-ink)_calc(10%*var(--ink-k)),transparent)]"
  ></div>

  <div class={row}>
    <span class={name}>Show all levels</span>
    <SegmentedControl
      label="Show all levels"
      value={showAll}
      options={onOff}
      onSelect={onShowAll}
    />
  </div>
  <p class={hint}>A level bar above every module, not only the one you point at.</p>

  {#if limiter}
    <p class={hint}>
      A limiter on the output always keeps peaks under −1 dBFS, so nothing can blast your speakers.
    </p>
  {/if}
</StatusSlideout>
