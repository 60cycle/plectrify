<script lang="ts">
  import { DotsThreeIcon, StarIcon } from 'phosphor-svelte';
  import type { Snippet } from 'svelte';
  import Popover from '../../lib/components/Popover.svelte';
  import { tooltip } from '../../lib/components/tooltip.svelte';

  /**
   * The two buttons in a drawer tile's top-right corner — a ⋯ menu holding
   * everything that edits the tile's subject, and the star — shared by patch
   * and plugin tiles. Two targets rather than a row of them, so the corner of
   * the picture stays mostly picture and nothing destructive sits one slip
   * from the star. Faded out rather than removed while the pointer is
   * elsewhere, so the keyboard still reaches them and a lit star sits in the
   * corner alone.
   *
   * The tile carries the `drawer-tile` class (what reveals the buttons on
   * hover) and `on-picture` while a picture fills it (what backs them in the
   * scrim's black). A panel the menu opens on its own — tags, look, picture —
   * is the tile's: the menu's row closes the menu and presses that panel's
   * unseen anchor, so the panel hangs from the tile rather than from a row
   * that has just gone.
   *
   * At the small size (`compact`) the pair sits at the right end of a
   * one-line tile, and the tile makes room for it rather than letting it
   * cover the name: the tile's title row is padded by `--corner-room`
   * (defined below), which is nothing at rest, the lit star's width while
   * the tile is a favourite, and both buttons' while the pointer or focus is
   * on the tile or one of its panels is open. The name is truncated short of
   * the buttons instead of running under them, and the rest of the tile —
   * grip, picture, name — stays one uncovered thing to take hold of.
   */
  interface Props {
    /** What the tile is, for the buttons' labels ("More for …"). */
    name: string;
    favorite?: boolean;
    /** Absent: the star is only drawn, lit, while `favorite`. */
    onToggleFavorite?: () => void;
    /** A names-only tile: the pair sits at the title's right end, in room the
        tile keeps for it (`--corner-room`). */
    compact?: boolean;
    /** A panel the menu opened is showing: the ⋯ stays lit with it. */
    active?: boolean;
    /** The menu's rows. `close` wraps a row's action so the menu closes
        before it runs. Absent: the star alone (the TONE3000 card, which has
        nothing to edit). */
    menu?: Snippet<[(action: () => void) => () => void]>;
  }

  let {
    name,
    favorite = false,
    onToggleFavorite,
    compact = false,
    active = false,
    menu,
  }: Props = $props();

  let open = $state(false);
  let moreEl = $state<HTMLElement>();

  function close(action: () => void) {
    return () => {
      open = false;
      action();
    };
  }

  /** Open the menu from elsewhere — a right-click on the tile — by pressing
      the ⋯, so it hangs from the corner either way. */
  export function openMenu() {
    if (!open) moreEl?.click();
  }
</script>

<div
  class={[
    'tile-corner absolute z-10 flex items-center gap-1',
    compact ? 'compact inset-y-0 right-1' : 'top-1.5 right-1.5',
  ]}
>
  {#if menu}
    <Popover bind:open maxHeight={240} gap={6} align="end" ariaHasPopup="menu">
      {#snippet trigger(props, isOpen)}
        <button
          {...props}
          bind:this={moreEl}
          class={['tile-action', (isOpen || active) && 'active']}
          aria-label="More for {name}"
          {@attach tooltip('More')}
        >
          <DotsThreeIcon size={16} weight="bold" />
        </button>
      {/snippet}
      <!-- The rows take the drawer's menu size (DrawerViewMenu's): a row button
         sets no size of its own, and the panel is portaled to <body>. As wide
         as its longest row and no wider; the cap only keeps a long name from
         stretching it across the drawer. -->
      <div class="flex w-max max-w-64 flex-col p-1 text-[.8rem]" role="menu" aria-label={name}>
        {@render menu(close)}
      </div>
    </Popover>
  {/if}
  {#if onToggleFavorite}
    <button
      type="button"
      class={['tile-action tile-star', favorite && 'lit']}
      onclick={onToggleFavorite}
      aria-pressed={favorite}
      aria-label={favorite ? `Unstar ${name}` : `Star ${name}`}
      {@attach tooltip(favorite ? 'Remove from Favourites' : 'Add to Favourites')}
    >
      <StarIcon size={14} weight={favorite ? 'fill' : 'regular'} />
    </button>
  {:else if favorite}
    <span class="tile-action tile-star lit" aria-label="Favourite">
      <StarIcon size={12} weight="fill" />
    </span>
  {/if}
</div>

<style>
  /* The room a names-only tile keeps at its title's end for this corner (see
     the doc comment). The tile carries `compact-tile`, and `is-favorite`
     while starred. */
  :global(.compact-tile) {
    --corner-room: 0.5rem;
  }
  :global(.compact-tile.is-favorite) {
    --corner-room: 1.875rem;
  }
  :global(.compact-tile:hover),
  :global(.compact-tile:focus-within),
  :global(.compact-tile:has([aria-expanded='true'])) {
    --corner-room: 3.5rem;
  }

  /* Round, like the module card's controls over its cover. */
  .tile-action {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 1.625rem;
    height: 1.625rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-panel-solid) 90%, transparent);
    color: var(--color-muted);
    cursor: pointer;
    opacity: 0;
    transition:
      opacity 0.15s ease,
      color 0.15s ease,
      background-color 0.15s ease;
  }
  /* Beside the name rather than over a picture, so no backing: the title
     row has made room for them. */
  .compact .tile-action {
    width: 1.5rem;
    height: 1.5rem;
    background: transparent;
  }
  .compact .tile-action:hover {
    background: color-mix(in srgb, var(--color-ink) 10%, transparent);
  }
  /* Over a picture: the scrim's black, so a white glyph reads on any photo. */
  :global(.on-picture) .tile-action {
    background: rgb(0 0 0 / 0.6);
    box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12);
    color: rgb(255 255 255 / 0.85);
  }
  :global(.on-picture) .tile-action:hover {
    background: rgb(0 0 0 / 0.85);
  }
  /* Shown on hover and focus, and held while any of the tile's panels is
     open — the pointer is over the panel then, not the tile. */
  :global(.drawer-tile:hover) .tile-action,
  :global(.drawer-tile:focus-within) .tile-action,
  :global(.drawer-tile:has([aria-expanded='true'])) .tile-action,
  .tile-action.lit {
    opacity: 1;
  }
  .tile-action:hover,
  .tile-action.active {
    color: var(--drawer-accent, var(--color-accent));
  }
  .tile-star.lit,
  .tile-star:hover {
    color: var(--color-hot);
  }
  span.tile-star {
    cursor: default;
  }
</style>
