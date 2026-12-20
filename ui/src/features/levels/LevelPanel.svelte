<script lang="ts">
  import SegmentedControl from '../../lib/components/SegmentedControl.svelte';
  import StatusSlideout from '../status/StatusSlideout.svelte';

  /**
   * The LEVEL pill's slideout, built like the mute's: a panel floating above
   * the bar, pointing at the pill. It says what the pill does — a click is
   * the whole action, and nothing about the word LEVEL tells a player it will
   * listen first — and holds auto level's only two preferences, beside the
   * thing they govern rather than in Settings.
   */
  interface Props {
    /** The automatic pass after a chain change: on or off. */
    autoLevel: boolean;
    onAutoLevel: (on: boolean) => void;
    /** Every card's level bar shown at all times, not only on hover. */
    showAll: boolean;
    onShowAll: (on: boolean) => void;
    /** The output limiter is this host's (standalone only). */
    limiter: boolean;
  }

  let { autoLevel, onAutoLevel, showAll, onShowAll, limiter }: Props = $props();

  const onOff = [
    { value: true, label: 'On' },
    { value: false, label: 'Off' },
  ];
</script>

<StatusSlideout class="w-max max-w-[21rem]">
  <!-- What a click does, first: the pill is the action, this is the manual. A
       headline a glance can take in, then the longer version in plain words —
       no "gain staging", which is the idea, not what a player calls it. -->
  <p
    class="max-w-full px-[.35rem] pt-[.1rem] font-sans text-[.75rem] leading-[1.35] font-semibold text-[color:color-mix(in_srgb,var(--color-ink)_85%,transparent)]"
  >
    Sets the volume of every module for you, while you play.
  </p>
  <p class="max-w-full px-[.35rem] pb-[.2rem] font-sans text-[.68rem] leading-[1.4] text-muted">
    Click LEVEL and play for a few seconds, the way you normally would. Each module that makes your
    sound quieter is turned back up, each one that gets too loud is turned down, and boosts and
    drives keep the push you gave them. Then the output is set to a comfortable level. Not what you
    wanted? Undo it from the notice that follows.
  </p>

  <div class="flex items-center justify-between gap-3 py-[.1rem] pr-[.1rem] pl-[.35rem]">
    <span class="text-[color:color-mix(in_srgb,var(--color-ink)_80%,transparent)]">Auto level</span>
    <SegmentedControl label="Auto level" value={autoLevel} options={onOff} onSelect={onAutoLevel} />
  </div>
  <p class="max-w-full px-[.35rem] pb-[.1rem] font-sans text-[.68rem] leading-[1.4] text-muted">
    After you add, remove or move a module, it listens the next time you play and turns down only a
    module that clips — too loud and distorting. Nothing else is changed.
  </p>

  <div class="flex items-center justify-between gap-3 py-[.1rem] pr-[.1rem] pl-[.35rem]">
    <span class="text-[color:color-mix(in_srgb,var(--color-ink)_80%,transparent)]"
      >Show all levels</span
    >
    <SegmentedControl
      label="Show all levels"
      value={showAll}
      options={onOff}
      onSelect={onShowAll}
    />
  </div>
  <p class="max-w-full px-[.35rem] pb-[.1rem] font-sans text-[.68rem] leading-[1.4] text-muted">
    A level bar above every module. Off: a module shows its bar when you point at it, and a CLIP
    badge when it clips.
  </p>

  {#if limiter}
    <p class="max-w-full px-[.35rem] pb-[.1rem] font-sans text-[.68rem] leading-[1.4] text-muted">
      Either way, a limiter on the output keeps every peak under −1 dBFS, so nothing can blast your
      speakers.
    </p>
  {/if}
</StatusSlideout>
