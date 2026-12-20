<script lang="ts">
  import { CaretRightIcon, type PlugIcon } from 'phosphor-svelte';
  import type { Snippet } from 'svelte';
  import { slide } from 'svelte/transition';
  import { createReveal } from '../../lib/components/reveal.svelte';

  /**
   * One group of a panel's accordion (Settings, Packages): a heading that
   * names the group and says where it stands, and the group's contents under
   * it while it is open.
   *
   * The summary is the point. Closed, the panel reads as a list of answers
   * ("Modern dark", "3 hidden", "2 of 4"), so most visits end at the list,
   * and the one group someone came to change opens in place without the rest
   * of the panel moving away from them. Which group is open is the panel's
   * business (one at a time), so this only reports the click.
   *
   * Without `children` the heading is a link rather than a toggle: the caret
   * stays pointing right and the click goes somewhere else (MIDI's own view).
   */
  interface Props {
    label: string;
    icon: typeof PlugIcon;
    /** What the group is set to, in a few words. A snippet when it needs more
        than text — a preview, a status dot. */
    summary?: string | Snippet;
    /** The summary is a problem the user should see without opening the
        group: no audio device, a failed backup. */
    warn?: boolean;
    open?: boolean;
    /** While open, take whatever height the column has left, so a long list
        inside (MIDI's 26 rigs) scrolls in the panel's full height rather
        than in a fixed box. The list itself says it gives way (min-h-0 and
        its own scroll); the section and body only pass the height down. */
    fill?: boolean;
    onToggle: () => void;
    children?: Snippet;
  }

  let {
    label,
    icon: Icon,
    summary,
    warn = false,
    open = false,
    fill = false,
    onToggle,
    children,
  }: Props = $props();

  const bodyId = $props.id();
  const reveal = createReveal();
  const expanded = $derived(open && children !== undefined);
</script>

<section
  class={[
    'border-t border-control-edge-hair first:border-t-0',
    fill && expanded ? 'flex min-h-0 flex-auto flex-col' : 'flex-none',
  ]}
>
  <h3 class="flex-none">
    <button
      type="button"
      class="flex min-h-[2.55rem] w-full cursor-pointer items-center gap-[.55rem] px-[.6rem] text-left outline-none [transition:var(--ctl-transition)] hover:bg-control-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
      aria-expanded={children ? expanded : undefined}
      aria-controls={children ? bodyId : undefined}
      onclick={onToggle}
    >
      <Icon
        size={16}
        aria-hidden="true"
        class={['flex-none transition-colors', expanded ? 'text-accent' : 'text-muted']}
      />
      <span class="flex-none text-[.8rem] font-medium text-ink">{label}</span>
      <span
        class={[
          'flex min-w-0 flex-1 items-center justify-end gap-[.4rem] text-[.72rem]',
          warn ? 'text-warn' : 'text-muted',
        ]}
      >
        {#if typeof summary === 'function'}
          {@render summary()}
        {:else if summary}
          <span class="truncate">{summary}</span>
        {/if}
      </span>
      <CaretRightIcon
        size={11}
        weight="bold"
        aria-hidden="true"
        class={[
          'flex-none text-[color-mix(in_srgb,var(--color-ink)_40%,transparent)] transition-transform duration-150',
          expanded && 'rotate-90',
        ]}
      />
    </button>
  </h3>
  {#if expanded && children}
    <!-- A shade darker than the headings, so the open group reads as one block
         hanging from its heading rather than as more rows of the list. -->
    <div
      id={bodyId}
      class={[
        'border-t border-control-edge-hair bg-[color-mix(in_srgb,var(--color-void)_14%,transparent)] pt-[.2rem] pb-[.35rem]',
        fill && 'flex min-h-0 flex-auto flex-col',
      ]}
      transition:slide={reveal.slide()}
    >
      {@render children()}
    </div>
  {/if}
</section>
