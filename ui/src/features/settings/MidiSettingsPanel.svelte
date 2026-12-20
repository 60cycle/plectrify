<script lang="ts" module>
  /** The MIDI view's groups. Rigs opens first: it is what most visits are for. */
  type MidiSectionId = 'controller' | 'rigs' | 'scenes';

  /** Which group was open when the view last closed, so it reopens there for
      the rest of the session — the same memory the Settings list keeps. */
  let lastOpenSection: MidiSectionId | null = 'rigs';
</script>

<script lang="ts">
  import { ArrowsClockwiseIcon, SquaresFourIcon, StackIcon, UsbIcon } from 'phosphor-svelte';
  import { onDestroy, onMount } from 'svelte';
  import type { EngineBridge } from '../../lib/engine/EngineBridge';
  import type { MidiActionId, MidiTrigger } from '../../lib/engine/types';
  import {
    assignBinding,
    clearBinding,
    clearBindings,
    describeTrigger,
    isPress,
    triggerOf,
  } from '../../lib/engine/midi';
  import Button from '../../lib/components/Button.svelte';
  import Card from '../../lib/components/Card.svelte';
  import RowButton from '../../lib/components/RowButton.svelte';
  import SettingsSection from '../../lib/components/AccordionSection.svelte';
  import { RIG_SHORTCUT_KEYS, SCENE_SHORTCUT_KEYS } from '../rack/shortcutKeys';

  interface Props {
    engine: EngineBridge;
    /** False when the host (a DAW) owns the MIDI devices: the Inputs strip
        makes no sense there, but the bindings below still work — the track's
        MIDI arrives on the same event stream. */
    midiDevicesAvailable?: boolean;
    midiBindings: Record<string, MidiTrigger>;
    onSetAppSettings: (settings: { midiBindings: Record<string, MidiTrigger> }) => void;
    /** True while this view's MIDI learn is armed. Bindable so App can pause
        the rack's live dispatch during a learn, and disarm it from outside —
        one armed learn app-wide, the looper's contract. */
    midiLearning?: boolean;
    /** True while a MIDI learn elsewhere (tuner, rack, looper) is armed; the
        Learn buttons here refuse to arm a second one. */
    otherLearnActive?: boolean;
  }

  let {
    engine,
    midiDevicesAvailable = true,
    midiBindings,
    onSetAppSettings,
    midiLearning = $bindable(false),
    otherLearnActive = false,
  }: Props = $props();

  // The open-input list can change while the panel is up (hot-plug), so it is
  // subscribed rather than read once; the re-ask covers a push dropped while
  // the window was occluded (same pattern as the Info panel's refresh).
  // onMount rather than $effect: the engine is created once for the app's
  // lifetime, so there is nothing to react to.
  let devices = $state<string[]>([]);
  onMount(() => {
    engine.refreshMidiDevices();
    return engine.subscribeMidiDevices((names) => (devices = names));
  });

  // The action currently in learn mode, if any. One at a time: starting a
  // second learn moves the "Listening…" state rather than stacking it.
  // midiLearning is its bindable mirror, kept in step by setLearning below.
  let learning = $state<MidiActionId | null>(null);

  function setLearning(next: MidiActionId | null) {
    learning = next;
    midiLearning = next !== null;
  }

  // Nothing outside ever disarms an armed learn here — the other learn
  // surfaces refuse to arm beside it (their otherLearnActive) instead of
  // stealing — so the mirror only flows upward, through setLearning.
  // A panel can be navigated away from mid-learn (back row, tool switch,
  // collapse); a dead flag left true would block every other Learn app-wide.
  onDestroy(() => (midiLearning = false));

  // Learn capture: the first press while listening becomes the binding.
  // Releases are ignored (same isPress the matcher uses), so a pedal at rest
  // or a switch release can't be captured. Conflicts are last-learn-wins —
  // assignBinding steals the trigger and the stolen row visibly goes empty.
  onMount(() =>
    engine.subscribeMidiEvents((events) => {
      if (learning === null) return;
      const press = events.find(isPress);
      if (!press) return;
      onSetAppSettings({ midiBindings: assignBinding(midiBindings, learning, triggerOf(press)) });
      setLearning(null);
    }),
  );

  // One control per row, cycling clear → learn → cancel on successive clicks.
  // Clearing does not arm: unmapping a switch is a thing you do on its own, and
  // a click that both dropped the binding and started listening would capture
  // the next stray press from any pedal on the board.
  function activate(actionId: MidiActionId) {
    confirmingClear = null;
    if (learning === actionId) {
      setLearning(null);
      return;
    }
    if (midiBindings[actionId]) {
      onSetAppSettings({ midiBindings: clearBinding(midiBindings, actionId) });
      return;
    }
    if (otherLearnActive) return; // one armed learn app-wide
    setLearning(actionId);
  }

  // Escape backs out of a pending clear or an armed learn. Handled on the
  // panel root and stopped there, so the sidebar's own Escape (which restores
  // the stage view) only fires once there is nothing left to back out of.
  function handleKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    if (confirmingClear !== null) {
      confirmingClear = null;
      e.stopPropagation();
      return;
    }
    if (learning !== null) {
      setLearning(null);
      e.stopPropagation();
    }
  }

  // The accordion: one group open at a time, or none, as in Settings. Closing
  // or switching away from a group also backs out of what was pending in it —
  // a learn still listening behind a closed heading would bind the next press
  // from any pedal on the board, and nobody could see why.
  let openSection = $state<MidiSectionId | null>(lastOpenSection);
  function toggleSection(id: MidiSectionId) {
    setLearning(null);
    confirmingClear = null;
    openSection = lastOpenSection = openSection === id ? null : id;
  }

  const hintClass =
    'text-[.7rem] leading-[1.35] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]';

  interface ActionRow {
    id: MidiActionId;
    label: string;
  }

  interface Section {
    id: MidiSectionId;
    title: string;
    /** Singular noun for the clear-all prompt: "rig", "scene". */
    noun: string;
    prev: ActionRow;
    next: ActionRow;
    /** The indexed rows: one per rig or scene position. */
    rows: ActionRow[];
  }

  // Every bindable position gets a row whether or not a rig/scene exists there
  // yet — mappings target positions, and a controller is usually programmed
  // once, ahead of the library growing into it. Rigs are lettered like their
  // A–Z keyboard keys; scenes are numbered like their 1–0 keys.
  const rigRows: ActionRow[] = RIG_SHORTCUT_KEYS.map((key, i) => ({
    id: `rig:${i}`,
    label: `Rig ${key}`,
  }));
  const sceneRows: ActionRow[] = SCENE_SHORTCUT_KEYS.map((_, i) => ({
    id: `scene:${i}`,
    label: `Scene ${i + 1}`,
  }));

  const rigSection: Section = {
    id: 'rigs',
    title: 'Rigs',
    noun: 'rig',
    prev: { id: 'rigPrev', label: 'Previous rig' },
    next: { id: 'rigNext', label: 'Next rig' },
    rows: rigRows,
  };
  const sceneSection: Section = {
    id: 'scenes',
    title: 'Scenes',
    noun: 'scene',
    prev: { id: 'scenePrev', label: 'Previous scene' },
    next: { id: 'sceneNext', label: 'Next scene' },
    rows: sceneRows,
  };

  const actionIdsOf = (section: Section): MidiActionId[] =>
    [section.prev, section.next, ...section.rows].map((row) => row.id);

  /** Everything the section's Clear all would drop, verb rows included. */
  const boundInSection = (section: Section) =>
    actionIdsOf(section).filter((id) => midiBindings[id]).length;

  // The section whose Clear all is awaiting confirmation, if any. Wiping a
  // controller someone spent an evening programming is not a thing one stray
  // click should do, and the two sections confirm independently.
  // Raw, not a proxy: this holds one of the two section constants and is only
  // ever replaced, and a proxied copy would never `===` the constant it stands
  // for — which is exactly how the markup below identifies it.
  let confirmingClear = $state.raw<Section | null>(null);

  function askClear(section: Section) {
    // An armed learn would otherwise still be listening behind the prompt and
    // could bind the next press while the user is reading it.
    setLearning(null);
    confirmingClear = section;
  }

  function confirmClear(section: Section) {
    onSetAppSettings({ midiBindings: clearBindings(midiBindings, actionIdsOf(section)) });
    confirmingClear = null;
  }
</script>

{#snippet actionRow(row: ActionRow)}
  {@const bound = midiBindings[row.id]}
  {@const armed = learning === row.id}
  <div
    class={[
      'group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-[.1rem] pr-[.35rem] pl-[.6rem] hover:bg-[color-mix(in_srgb,var(--color-ink)_6%,transparent)]',
      armed && 'bg-[color-mix(in_srgb,var(--color-accent)_6%,transparent)]',
    ]}
  >
    <span
      class={[
        'overflow-hidden text-[.8rem] text-ellipsis whitespace-nowrap',
        bound && !armed ? 'text-ink' : 'text-[color-mix(in_srgb,var(--color-ink)_70%,transparent)]',
      ]}
      title={row.label}>{row.label}</span
    >
    <button
      type="button"
      class={[
        'inline-flex h-[1.6rem] min-w-[7.5rem] cursor-pointer items-center justify-center rounded-[.35rem] border px-2 text-center font-medium transition-[color,border-color,background-color] duration-140 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
        armed
          ? 'border-accent bg-[color-mix(in_srgb,var(--color-accent)_12%,transparent)] text-[.75rem] text-accent shadow-(--shadow-glow-accent-sm)'
          : bound
            ? 'border-[color-mix(in_srgb,var(--color-accent)_28%,transparent)] bg-[color-mix(in_srgb,var(--color-accent)_8%,transparent)] font-mono text-[.6875rem] text-accent group-hover:border-[color-mix(in_srgb,var(--color-danger)_55%,transparent)] group-hover:bg-[color-mix(in_srgb,var(--color-danger)_10%,transparent)] group-hover:text-danger'
            : 'border-transparent bg-transparent text-[.75rem] text-muted group-hover:border-[color-mix(in_srgb,var(--color-ink)_calc(18%*var(--ink-k)),transparent)] group-hover:text-ink',
      ]}
      aria-pressed={armed}
      aria-label={bound && !armed
        ? `${row.label}: ${describeTrigger(bound)} — click to clear`
        : `Learn a trigger for ${row.label}`}
      title={bound && !armed ? 'Click to clear' : undefined}
      onclick={() => activate(row.id)}
    >
      {#if armed}
        Listening…
      {:else if bound}
        {describeTrigger(bound)}
      {:else}
        Learn
      {/if}
    </button>
  </div>
{/snippet}

<!-- Rigs and scenes get the identical shape: one group each, whose heading
     says how many of its switches are mapped. Open, the two verb rows sit above
     a hairline, the indexed rows scroll below it in whatever height the panel
     has, and a foot row carries the how-to and Clear all. -->
{#snippet sectionGroup(section: Section, icon: typeof StackIcon)}
  {@const mapped = boundInSection(section)}
  <SettingsSection
    label={section.title}
    {icon}
    summary={mapped === 0 ? 'None mapped' : `${mapped} mapped`}
    open={openSection === section.id}
    fill
    onToggle={() => toggleSection(section.id)}
  >
    <div class="flex-none">
      {@render actionRow(section.prev)}
      {@render actionRow(section.next)}
    </div>
    <!-- Every bindable position, whether or not a rig or scene exists there
         yet. A floor of four rows, so the list stays usable when the panel is
         short; past that the sidebar's own scroller takes over. -->
    <div
      class="mt-[.2rem] min-h-[7.5rem] flex-auto overflow-y-auto border-t border-control-edge-hair pt-[.2rem]"
    >
      {#each section.rows as row (row.id)}
        {@render actionRow(row)}
      {/each}
    </div>
    <!-- The confirm takes the foot row it was asked from: the prompt lands where
         the click did. Wiping a controller someone spent an evening programming
         is not a thing one stray click should do. -->
    <div
      class="flex min-h-[2.1rem] flex-none items-center gap-2 border-t border-control-edge-hair pt-[.2rem] pr-[.35rem] pl-[.6rem]"
    >
      {#if confirmingClear === section}
        <span class="min-w-0 flex-1 truncate text-[.72rem] text-ink/80">
          Clear {mapped}
          {section.noun} mapping{mapped === 1 ? '' : 's'}?
        </span>
        <Button variant="ghost" size="sm" onclick={() => (confirmingClear = null)}>Cancel</Button>
        <Button variant="ghost" size="sm" tone="danger" onclick={() => confirmClear(section)}>
          Clear
        </Button>
      {:else}
        <span class={['min-w-0 flex-1', hintClass]}>
          Learn, then press a switch. Click a mapping to clear it.
        </span>
        <!-- Kept mounted but disabled with nothing to clear, so the row keeps
             its shape as the first mapping is learned. -->
        <Button
          variant="ghost"
          size="sm"
          tone="warn"
          disabled={mapped === 0}
          aria-label={`Clear all ${section.noun} mappings`}
          tip={`Clear all ${section.noun} mappings, including previous and next`}
          onclick={() => askClear(section)}
        >
          Clear all
        </Button>
      {/if}
    </div>
  </SettingsSection>
{/snippet}

{#snippet controllerSummary()}
  {#if !midiDevicesAvailable}
    <span class="truncate">From your DAW</span>
  {:else if devices.length > 0}
    <span
      class="size-[.4rem] flex-none rounded-full bg-accent shadow-[0_0_6px_color-mix(in_srgb,var(--color-accent)_calc(60%*var(--glow-k)),transparent)]"
      aria-hidden="true"
    ></span>
    <span class="truncate">{devices[0]}</span>
    {#if devices.length > 1}
      <span class="flex-none tabular-nums">+{devices.length - 1}</span>
    {/if}
  {:else}
    <span class="truncate">None detected</span>
  {/if}
{/snippet}

<!-- The Escape handler lives on the root so it runs (and stops) before the
     sidebar's window-level Escape un-stages the looper's stage view. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="flex min-h-0 flex-1 flex-col gap-[.5rem] px-[.6rem] pt-2 pb-[.6rem]"
  onkeydown={handleKeydown}
>
  <!-- Shrinks rather than grows: closed, it is three headings tall; with Rigs
       or Scenes open, that group's list gives way to fit the panel. -->
  <Card class="min-h-0 flex-initial">
    <!-- The controller first, because every "my pedal does nothing" begins
         with a controller that never showed up here. Its heading answers that
         without opening: the first input's name, or that there is none. In a
         DAW the host owns the devices, so the group says where MIDI comes from
         instead of listing anything. -->
    <SettingsSection
      label="Controller"
      icon={UsbIcon}
      summary={controllerSummary}
      open={openSection === 'controller'}
      onToggle={() => toggleSection('controller')}
    >
      {#if !midiDevicesAvailable}
        <p class={['px-[.6rem] py-[.35rem]', hintClass]}>
          MIDI arrives from your DAW's track routing.
        </p>
      {:else}
        <!-- One row per input, the whole width each: a name like Linux's
             "Midi Through Port-0" wraps rather than being cut (issue #28). -->
        <div role="status" aria-label="Connected MIDI inputs">
          {#each devices as device (device)}
            <div class="flex items-start gap-2 px-[.6rem] py-[.3rem] text-[.8rem] text-ink/85">
              <span
                class="mt-[.4rem] size-1.5 flex-none rounded-full bg-accent shadow-[0_0_6px_color-mix(in_srgb,var(--color-accent)_calc(60%*var(--glow-k)),transparent)]"
                aria-hidden="true"
              ></span>
              <span class="min-w-0 break-words">{device}</span>
            </div>
          {:else}
            <p class="px-[.6rem] py-[.3rem] text-[.8rem] text-muted">No MIDI inputs detected</p>
          {/each}
        </div>
        <RowButton
          class="gap-2 rounded-none text-[.8rem]"
          tip="Re-scan the connected MIDI inputs"
          onclick={() => engine.refreshMidiDevices()}
        >
          <ArrowsClockwiseIcon size={15} aria-hidden="true" />
          Refresh
        </RowButton>
        <p class={['px-[.6rem] pb-[.2rem]', hintClass]}>
          Not listed? Plug it in and click Refresh.
        </p>
      {/if}
    </SettingsSection>
    <!-- No tuner group here: its binding is learned on the tuner itself (hover
         it in the status bar), beside the readout it toggles. -->
    {@render sectionGroup(rigSection, StackIcon)}
    {@render sectionGroup(sceneSection, SquaresFourIcon)}
  </Card>
  <!-- About other panels, not this one, so it sits outside the card. -->
  <p class={['flex-none px-[.15rem]', hintClass]}>
    Rig and scene switching works in Perform mode. The tuner and the output mute are mapped on
    themselves in the status bar, and the looper, metronome and song transport on the tools.
  </p>
</div>
