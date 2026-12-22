<script lang="ts">
  import { untrack } from 'svelte';
  import type { JamTrack } from '../../lib/engine/types';
  import {
    JAM_KEY_CHOICES,
    JAM_STYLES,
    MAX_JAM_BPM,
    MAX_JAM_NAME_LENGTH,
    MIN_JAM_BPM,
    keyChoiceOf,
    parseBpm,
    videoIdFromLink,
  } from '../../lib/engine/jamTracks';
  import Button from '../../lib/components/Button.svelte';
  import InlineConfirmRow from '../../lib/components/InlineConfirmRow.svelte';
  import Select from '../../lib/components/Select.svelte';
  import TextField from '../../lib/components/TextField.svelte';

  /**
   * One of the user's own tracks: a new one, made from a pasted link, or one
   * they already added.
   *
   * Only the link and the name are asked for. The rest is what the filters read,
   * and an empty field means "not stated", so nobody has to know a track's key
   * to keep it.
   */
  interface Props {
    /** The track being edited; absent for a new one. */
    track?: JamTrack;
    /** Why this video cannot be added, or null when it can. */
    refuse?: (id: string) => string | null;
    onSave: (track: JamTrack) => void;
    onCancel: () => void;
    onDelete?: () => void;
  }

  let { track, refuse, onSave, onCancel, onDelete }: Props = $props();

  // Seeded once: the editor mounts per track and unmounts when it closes.
  const initial = untrack(() => track);
  let link = $state('');
  let name = $state(initial?.name ?? '');
  let style = $state(initial?.styles[0] ?? '');
  let key = $state(keyChoiceOf(initial?.key));
  let tempo = $state(initial?.bpm?.toString() ?? '');
  let channel = $state(initial?.channel ?? '');
  let problem = $state('');
  let confirmingDelete = $state(false);

  const styleOptions = [
    { value: '', label: 'Not stated' },
    ...JAM_STYLES.map(({ id, label }) => ({ value: id as string, label })),
  ];
  const keyOptions = [{ value: '', label: 'Not stated' }, ...JAM_KEY_CHOICES];

  function save(event: SubmitEvent) {
    event.preventDefault();
    const id = track?.id ?? videoIdFromLink(link);
    const bpm = parseBpm(tempo);
    if (!id) problem = 'Paste the link of one YouTube video.';
    else if (!track && refuse?.(id)) problem = refuse(id) ?? '';
    else if (!name.trim()) problem = 'Give the track a name.';
    else if (tempo.trim() && bpm === undefined)
      problem = `Tempo is a number from ${MIN_JAM_BPM} to ${MAX_JAM_BPM}, or empty.`;
    else
      onSave({
        id,
        name: name.trim(),
        styles: style ? [style] : [],
        ...(key && { key }),
        ...(bpm !== undefined && { bpm }),
        ...(channel.trim() && { channel: channel.trim() }),
      });
  }

  const rowClass = 'flex items-center gap-[.45rem]';
  const labelClass =
    'w-[3.4rem] flex-none font-mono text-[.62rem] leading-normal font-semibold tracking-[.06em] text-muted uppercase';
</script>

<form
  class="flex flex-col gap-[.3rem] border-l-2 border-control-edge py-[.35rem] pr-[.4rem] pl-2"
  aria-label={track ? `Edit ${track.name}` : 'Add a track'}
  onsubmit={save}
>
  {#if !track}
    <label class={rowClass}>
      <span class={labelClass}>Link</span>
      <TextField
        size="sm"
        class="flex-1"
        bind:value={link}
        {@attach (el: HTMLElement) => el.focus({ preventScroll: true })}
        placeholder="https://www.youtube.com/watch?v=…"
      />
    </label>
  {/if}
  <label class={rowClass}>
    <span class={labelClass}>Name</span>
    <TextField size="sm" class="flex-1" bind:value={name} maxlength={MAX_JAM_NAME_LENGTH} />
  </label>
  <div class={rowClass}>
    <span class={labelClass}>Style</span>
    <Select
      options={styleOptions}
      value={style}
      aria-label="Style"
      filterPlaceholder="Filter styles…"
      size="sm"
      variant="plain"
      class="min-w-0 flex-1"
      onSelect={(value) => (style = value)}
    />
  </div>
  <div class={rowClass}>
    <span class={labelClass}>Key</span>
    <Select
      options={keyOptions}
      value={key}
      aria-label="Key"
      filterPlaceholder="Filter keys…"
      size="sm"
      variant="plain"
      class="min-w-0 flex-1"
      onSelect={(value) => (key = value)}
    />
  </div>
  <label class={rowClass}>
    <span class={labelClass}>Tempo</span>
    <TextField
      size="sm"
      class="w-[4rem] tabular-nums"
      inputmode="numeric"
      bind:value={tempo}
      aria-label="Tempo in BPM"
    />
    <span class="font-mono text-[.62rem] font-medium text-muted" aria-hidden="true">BPM</span>
  </label>
  <label class={rowClass}>
    <span class={labelClass}>Channel</span>
    <TextField size="sm" class="flex-1" bind:value={channel} maxlength={MAX_JAM_NAME_LENGTH} />
  </label>

  {#if problem}
    <p class="m-0 font-sans text-[.68rem] leading-normal font-medium text-warn" role="alert">
      {problem}
    </p>
  {/if}

  {#if confirmingDelete && track && onDelete}
    <InlineConfirmRow
      message="Delete “{track.name}”?"
      confirmLabel="Delete"
      dense
      stacked
      onConfirm={onDelete}
      onCancel={() => (confirmingDelete = false)}
    />
  {:else}
    <div class="flex items-center gap-1 pt-[.1rem]">
      {#if track && onDelete}
        <Button variant="ghost" size="sm" tone="warn" onclick={() => (confirmingDelete = true)}>
          Delete
        </Button>
      {/if}
      <Button variant="ghost" size="sm" class="ml-auto" onclick={onCancel}>Cancel</Button>
      <Button type="submit" size="sm" tone="accent">{track ? 'Save' : 'Add'}</Button>
    </div>
  {/if}
</form>
