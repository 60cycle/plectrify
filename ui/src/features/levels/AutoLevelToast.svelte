<script lang="ts">
  import { CheckIcon, XIcon } from 'phosphor-svelte';
  import { formatTrimDb } from '../../lib/engine/autoLevel';
  import type { RackModule } from '../../lib/engine/types';
  import type { AutoLevelResult } from './autoLevelController.svelte';

  /**
   * What auto level just did, once, with Undo. The whole point of levelling
   * everything at once is that there is one thing to read and one thing to take
   * back. Non-modal and out of the way of the rack, like the persistence notice:
   * it can appear mid-song.
   */
  interface Props {
    result: AutoLevelResult;
    rack: RackModule[];
    onUndo: () => void;
    onDismiss: () => void;
  }

  let { result, rack, onUndo, onDismiss }: Props = $props();

  const names = $derived(new Map(rack.map((m) => [m.id, m.displayName ?? m.name])));
  const nothing = $derived(result.trims.length === 0 && result.output === null);
  const summary = $derived.by(() => {
    if (nothing) return 'Levels are fine — nothing to change';
    const parts = result.trims.map((t) => `${names.get(t.id) ?? 'Module'} ${formatTrimDb(t.toDb)}`);
    if (result.output) parts.push(`output ${formatTrimDb(result.output.toDb)}`);
    return `Levels set: ${parts.join(' · ')} dB`;
  });
</script>

<div
  class="fixed bottom-14 left-1/2 z-[67] flex max-w-[min(40rem,92vw)] -translate-x-1/2 items-center gap-3 rounded-[.4rem] border border-ink/14 bg-[color:color-mix(in_srgb,var(--color-void)_94%,transparent)] py-2 pr-2 pl-3 text-xs text-ink/85 shadow-2xl"
  role="status"
>
  <CheckIcon class="flex-none text-accent" size={15} weight="bold" aria-hidden="true" />
  <span class="min-w-0 truncate" title={summary}>{summary}</span>
  {#if !nothing}
    <button
      type="button"
      class="flex-none cursor-pointer rounded-[.3rem] border border-ink/16 bg-ink/4 px-[.6rem] py-[.2rem] font-semibold text-ink hover:bg-ink/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      onclick={onUndo}>Undo</button
    >
  {/if}
  <button
    type="button"
    class="flex-none cursor-pointer rounded-[.3rem] p-1 text-ink/55 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
    aria-label="Dismiss"
    onclick={onDismiss}><XIcon size={12} weight="bold" /></button
  >
</div>
