<script lang="ts" module>
  import { NO_JAM_FILTER, type JamFilter, type JamView } from '../../lib/engine/jamTracks';

  /** What the panel was narrowed to when it last closed. It unmounts on every
      collapse, and a player comes back to the same search between two tracks,
      so this lasts for the session; it is not a preference, so no longer. */
  let last: { filter: JamFilter; view: JamView } = { filter: NO_JAM_FILTER, view: 'all' };
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { slide } from 'svelte/transition';
  import {
    ArrowSquareOutIcon,
    CheckIcon,
    EyeIcon,
    EyeSlashIcon,
    MusicNoteIcon,
    PencilSimpleIcon,
    PlayIcon,
    PlusIcon,
    StarIcon,
  } from 'phosphor-svelte';
  import type { EngineBridge } from '../../lib/engine/EngineBridge';
  import type { AppSettings, JamTrack } from '../../lib/engine/types';
  import {
    EMPTY_JAM_LIST,
    allJamTracks,
    channelUrl,
    deleteOwnTrack,
    describeJamTrack,
    effectiveFilter,
    facetOptions,
    filterJamTracks,
    keyTile,
    noteRecent,
    offeredFacets,
    publishedLabel,
    saveOwnTrack,
    toggleId,
    tracksInView,
    watchUrl,
    type JamFacet,
    type JamOption,
    type JamList,
  } from '../../lib/engine/jamTracks';
  import Button from '../../lib/components/Button.svelte';
  import Card from '../../lib/components/Card.svelte';
  import IconButton from '../../lib/components/IconButton.svelte';
  import RowButton from '../../lib/components/RowButton.svelte';
  import SegmentedControl from '../../lib/components/SegmentedControl.svelte';
  import Select from '../../lib/components/Select.svelte';
  import TextField from '../../lib/components/TextField.svelte';
  import { createReveal } from '../../lib/components/reveal.svelte';
  import JamTrackEditor from './JamTrackEditor.svelte';
  import { loadJamList } from './jamList';

  /**
   * Jam tracks: backing tracks on YouTube, found by style, key, tempo and
   * channel. A click opens one in the user's own browser, and the rig plays on
   * beside it; nothing is played, embedded or downloaded here.
   *
   * The shipped list is read-only. What the user adds to it — stars, hidden
   * tracks, the last ones opened, links of their own — lives in settings.json.
   */
  interface Props {
    engine: EngineBridge;
    appSettings: AppSettings;
    onSetAppSettings: (settings: Partial<AppSettings>) => void;
  }

  let { engine, appSettings, onSetAppSettings }: Props = $props();

  const reveal = createReveal();

  let list = $state.raw<JamList>(EMPTY_JAM_LIST);
  let loaded = $state(false);
  onMount(async () => {
    list = await loadJamList();
    loaded = true;
  });

  /** Rows drawn at first and added each time the end comes near. The list runs
      to thousands, and a row is a dozen elements. */
  const PAGE = 80;
  let limit = $state(PAGE);
  let listEl = $state<HTMLElement>();

  let filter = $state.raw(last.filter);
  let chosenView = $state(last.view);
  let adding = $state(false);
  let editingId = $state('');

  const all = $derived(allJamTracks(list, appSettings));
  const own = $derived(new Set(appSettings.jamTracks.map((track) => track.id)));
  const favorites = $derived(new Set(appSettings.favoriteJamTracks));
  const hiddenCount = $derived(tracksInView(all, appSettings, 'hidden').length);
  // Hidden leaves the switch with the last hidden track, so a view that is no
  // longer on it falls back to the list.
  const view = $derived(chosenView === 'hidden' && hiddenCount === 0 ? 'all' : chosenView);
  const inView = $derived(tracksInView(all, appSettings, view));
  // Offered from everything there is rather than from the view, so the controls
  // do not come and go between All and Favourites.
  const facets = $derived(offeredFacets(all));
  const active = $derived(effectiveFilter(filter, facets));
  const found = $derived(filterJamTracks(inView, active));
  const filtered = $derived(Object.values(active).some((value) => value.trim() !== ''));
  /** The channel the header names, when the list on screen is all one
      channel's. A row then names a channel only when it is another: a line that
      says the same thing a thousand times leaves no room for what differs. */
  const credited = $derived(
    list.channels.length === 1
      ? list.channels[0]
      : list.channels.find((channel) => channel.name === active.channel),
  );

  const FACET_WORDS: Record<JamFacet, { any: string; filter: string }> = {
    style: { any: 'Any style', filter: 'Filter styles…' },
    key: { any: 'Any key', filter: 'Filter keys…' },
    tempo: { any: 'Any tempo', filter: 'Filter tempos…' },
    channel: { any: 'Any channel', filter: 'Filter channels…' },
  };

  /** A filter's menu: the row that switches it off, then its choices. */
  function choicesOf(facet: JamFacet): JamOption[] {
    return [{ value: '', label: FACET_WORDS[facet].any }, ...facetOptions(inView, active, facet)];
  }

  const VIEW_LABELS: Record<JamView, string> = {
    all: 'All',
    favorites: 'Favourites',
    recent: 'Recent',
    hidden: 'Hidden',
  };
  const views = $derived<JamView[]>([
    'all',
    'favorites',
    'recent',
    ...(hiddenCount > 0 ? (['hidden'] as const) : []),
  ]);

  /** A new question starts at the top of its answer. */
  function show(next: { filter?: JamFilter; view?: JamView }) {
    filter = next.filter ?? filter;
    chosenView = next.view ?? view;
    last = { filter, view: chosenView };
    limit = PAGE;
    editingId = '';
    listEl?.scrollTo({ top: 0 });
  }

  function open(track: JamTrack) {
    const url = watchUrl(track.id);
    if (!url) return;
    engine.openExternalUrl(url);
    onSetAppSettings({ recentJamTracks: noteRecent(appSettings.recentJamTracks, track.id) });
  }

  function refuse(id: string): string | null {
    const known = all.find((track) => track.id === id);
    if (!known) return null;
    return appSettings.hiddenJamTracks.includes(id)
      ? `You hid this one: “${known.name}”. It is under Hidden.`
      : `Already in the list: “${known.name}”.`;
  }

  function save(track: JamTrack) {
    onSetAppSettings({ jamTracks: saveOwnTrack(appSettings.jamTracks, track) });
    editingId = '';
    if (!adding) return;
    adding = false;
    // Onto the screen: a new track heads the unfiltered list.
    show({ filter: NO_JAM_FILTER, view: 'all' });
  }

  /** Draw the next rows as the end of the list comes near. */
  function growWhenNear(sentinel: HTMLElement) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) limit += PAGE;
      },
      { root: listEl, rootMargin: '400px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }
</script>

<!-- The row's picture: the key, in a colour it shares with the keys that have the
     same notes, so the eye can run down the list for tracks that fit together.
     Pointed at, it says what a click does. Drawn here rather than taken from
     YouTube: see AGENTS.md on thumbnails. -->
{#snippet tile(track: JamTrack)}
  {@const key = track.key === undefined ? null : keyTile(track.key)}
  <span
    class={[
      'grid size-9 flex-none place-items-center rounded-control-md font-mono text-[.75rem] font-semibold',
      key
        ? 'bg-[color-mix(in_oklch,oklch(62%_.13_var(--key-hue))_26%,var(--color-panel))] text-[color-mix(in_oklch,oklch(72%_.13_var(--key-hue))_70%,var(--color-ink))]'
        : 'bg-control-on text-muted',
    ]}
    style:--key-hue={key?.hue}
  >
    <span
      class="col-start-1 row-start-1 group-hover/row:invisible group-has-focus-visible/row:invisible"
    >
      {#if key}{key.label}{:else}<MusicNoteIcon size={15} aria-hidden="true" />{/if}
    </span>
    <PlayIcon
      size={15}
      weight="fill"
      class="invisible col-start-1 row-start-1 group-hover/row:visible group-has-focus-visible/row:visible"
      aria-hidden="true"
    />
  </span>
{/snippet}

<!-- One choice of a filter: how many tracks it leaves in a column of its own, so
     the numbers line up and a long name is what gives way. -->
{#snippet choice(option: JamOption, selected: boolean)}
  <span class={['flex items-center gap-[.4rem]', selected && 'font-semibold text-accent']}>
    {#if option.hue !== undefined}
      <!-- The colour this key's tile has in the list. -->
      <span
        class="size-2 flex-none rounded-full bg-[oklch(68%_.13_var(--key-hue))]"
        style:--key-hue={option.hue}
        aria-hidden="true"
      ></span>
    {/if}
    <span class={['min-w-0 flex-1 truncate', option.nested && 'pl-[.75rem]']}>{option.label}</span>
    {#if selected}
      <CheckIcon size={11} weight="bold" class="flex-none" aria-hidden="true" />
    {/if}
    {#if option.count !== undefined}
      <span class="flex-none text-[.68rem] font-medium text-muted tabular-nums"
        >{option.count.toLocaleString('en')}</span
      >
    {/if}
  </span>
  {#if option.value === ''}
    <span class="absolute inset-x-0 bottom-0 border-b border-control-edge-hair" aria-hidden="true"
    ></span>
  {/if}
{/snippet}

<section class="flex h-full flex-col gap-2 px-[.6rem] pt-2 pb-[.6rem]" aria-label="Jam tracks">
  <div class="flex flex-none items-center gap-[.35rem]">
    <TextField
      clearable
      class="flex-1"
      placeholder="Search tracks…"
      aria-label="Search jam tracks"
      bind:value={() => filter.search, (search) => show({ filter: { ...filter, search } })}
    />
    <IconButton
      size="sm"
      label="Add a track"
      tip="Add a YouTube link"
      aria-expanded={adding}
      onclick={() => (adding = !adding)}
    >
      <PlusIcon size={16} aria-hidden="true" />
    </IconButton>
  </div>

  {#if adding}
    <div class="flex-none" transition:slide={reveal.slide()}>
      <JamTrackEditor {refuse} onSave={save} onCancel={() => (adding = false)} />
    </div>
  {/if}

  {#if facets.length > 0}
    <div class="grid flex-none grid-cols-2 gap-[.35rem]">
      {#each facets as facet (facet)}
        <Select
          options={choicesOf(facet)}
          value={active[facet]}
          aria-label={FACET_WORDS[facet].any}
          filterPlaceholder={FACET_WORDS[facet].filter}
          variant="plain"
          wheel
          class={['w-full min-w-0', active[facet] && 'text-accent']}
          onSelect={(value) => show({ filter: { ...filter, [facet]: value } })}
          item={choice}
        />
      {/each}
    </div>
  {/if}

  <SegmentedControl
    label="Which tracks"
    class="h-(--ctl-field-height) flex-none"
    fill
    value={view}
    options={views.map((value) => ({ value, label: VIEW_LABELS[value] }))}
    onSelect={(value) => show({ view: value })}
  />

  <Card class="min-h-0 flex-1">
    <div
      class="flex min-h-[1.9rem] flex-none items-center justify-between gap-2 px-[.6rem] font-sans text-[.68rem] font-medium text-muted"
    >
      <span class="flex-none tabular-nums" role="status">
        {#if loaded}{found.length.toLocaleString('en')}
          {found.length === 1 ? 'track' : 'tracks'}{/if}
      </span>
      {#if filtered}
        <Button variant="link" class="mr-auto" onclick={() => show({ filter: NO_JAM_FILTER })}>
          Clear filters
        </Button>
      {/if}
      {#if credited}
        <!-- Whose music this is, always in sight. -->
        <Button
          variant="link"
          class="min-w-0"
          tip="Open the channel on YouTube"
          onclick={() => engine.openExternalUrl(channelUrl(credited))}
        >
          <span class="truncate">{credited.name}</span>
          <ArrowSquareOutIcon size={12} class="flex-none" aria-hidden="true" />
        </Button>
      {/if}
    </div>

    <ul
      bind:this={listEl}
      class="isolate m-0 flex min-h-0 flex-1 list-none flex-col overflow-y-auto p-0 pb-[.2rem]"
      aria-label={VIEW_LABELS[view]}
    >
      {#each found.slice(0, limit) as track (track.id)}
        {@const starred = favorites.has(track.id)}
        {@const about = describeJamTrack(track, credited?.name)}
        {@const published = publishedLabel(track)}
        <li class="flex-none">
          <div
            class="group/row relative flex items-center pr-[.25rem] [--row-reveal:0] hover:[--row-reveal:1] has-focus-visible:[--row-reveal:1]"
          >
            <RowButton
              dense
              class="gap-[.55rem] rounded-control-md [--ctl-pad-x:.35rem] [--ctl-pad-y:.3rem]"
              onclick={() => open(track)}
            >
              {@render tile(track)}
              <span class="flex min-w-0 flex-1 flex-col gap-[.08rem]">
                <span
                  class="truncate font-sans text-[.8rem] leading-normal font-[550] text-[color-mix(in_srgb,var(--color-ink)_90%,transparent)]"
                  >{track.name}</span
                >
                {#if about || published}
                  <span
                    class="flex min-w-0 font-sans text-[.68rem] leading-normal font-medium text-muted"
                  >
                    {#if about}<span class="truncate">{about}</span>{/if}
                    {#if published}<span class="flex-none whitespace-pre"
                        >{about ? ' · ' : ''}{published}</span
                      >{/if}
                  </span>
                {/if}
              </span>
              <!-- Gives its place to the row's own action while the row is
                   pointed at, so neither has to squeeze the name. -->
              {#if track.minutes || track.bpm}
                <span
                  class="flex flex-none flex-col items-end gap-[.08rem] font-sans text-[.68rem] leading-normal font-medium text-muted tabular-nums group-hover/row:invisible group-has-focus-visible/row:invisible"
                >
                  {#if track.minutes}<span>{track.minutes} min</span>{/if}
                  {#if track.bpm}<span>{track.bpm} BPM</span>{/if}
                </span>
              {/if}
              <span class="sr-only">Opens on YouTube</span>
            </RowButton>
            <span
              class={[
                'flex flex-none items-center',
                view !== 'hidden' && 'absolute right-[1.75rem]',
              ]}
            >
              {#if own.has(track.id)}
                <IconButton
                  reveal
                  label="Edit {track.name}"
                  tip="Edit"
                  aria-expanded={editingId === track.id}
                  onclick={() => (editingId = editingId === track.id ? '' : track.id)}
                >
                  <PencilSimpleIcon size={14} aria-hidden="true" />
                </IconButton>
              {:else}
                <IconButton
                  reveal={view !== 'hidden'}
                  label={view === 'hidden' ? `Show ${track.name} again` : `Hide ${track.name}`}
                  tip={view === 'hidden' ? 'Show again' : 'Hide'}
                  onclick={() =>
                    onSetAppSettings({
                      hiddenJamTracks: toggleId(appSettings.hiddenJamTracks, track.id),
                    })}
                >
                  {#if view === 'hidden'}
                    <EyeIcon size={14} aria-hidden="true" />
                  {:else}
                    <EyeSlashIcon size={14} aria-hidden="true" />
                  {/if}
                </IconButton>
              {/if}
            </span>
            {#if view !== 'hidden'}
              <IconButton
                reveal={!starred}
                tone="accent"
                label={starred
                  ? `Remove ${track.name} from favourites`
                  : `Add ${track.name} to favourites`}
                tip={starred ? 'Remove from favourites' : 'Add to favourites'}
                aria-pressed={starred}
                class="aria-pressed:bg-transparent"
                onclick={() =>
                  onSetAppSettings({
                    favoriteJamTracks: toggleId(appSettings.favoriteJamTracks, track.id),
                  })}
              >
                <StarIcon size={14} weight={starred ? 'fill' : 'regular'} aria-hidden="true" />
              </IconButton>
            {/if}
          </div>
          {#if editingId === track.id && own.has(track.id)}
            <div class="mr-[.3rem] mb-[.35rem] ml-[.6rem]" transition:slide={reveal.slide()}>
              <JamTrackEditor
                {track}
                onSave={save}
                onCancel={() => (editingId = '')}
                onDelete={() => onSetAppSettings(deleteOwnTrack(appSettings, track.id))}
              />
            </div>
          {/if}
        </li>
      {:else}
        {#if loaded}
          <li
            class="px-3 py-4 text-center font-sans text-[.72rem] leading-[1.45] font-medium text-muted"
          >
            {#if filtered}
              No track matches.
            {:else if view === 'favorites'}
              Star a track to keep it here.
            {:else if view === 'recent'}
              Tracks you open are listed here.
            {:else}
              The list could not be read. Close the panel and open it again to retry.
            {/if}
          </li>
        {/if}
      {/each}
      {#if found.length > limit}
        {#key limit}
          <li class="h-px flex-none" aria-hidden="true" {@attach growWhenNear}></li>
        {/key}
      {/if}
    </ul>
  </Card>
</section>
