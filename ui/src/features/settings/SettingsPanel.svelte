<script lang="ts" module>
  /** The groups of the Settings accordion that open in place. MIDI is not one:
      it is a link to a view of its own. */
  export type SettingsSectionId =
    | 'audio'
    | 'levels'
    | 'standby'
    | 'plugins'
    | 'appearance'
    | 'background'
    | 'tone3000'
    | 'backup';

  /** Which group was open when the panel last closed, so Settings reopens
      where it was left for the rest of the session. Module state, not a
      setting: it is where the user was looking, not a preference. */
  let lastOpenSection: SettingsSectionId | null = null;
</script>

<script lang="ts">
  import {
    ArchiveIcon,
    ArrowCounterClockwiseIcon,
    CameraIcon,
    StopIcon,
    CaretRightIcon,
    CaretLeftIcon,
    CloudArrowDownIcon,
    EraserIcon,
    EyeSlashIcon,
    FolderOpenIcon,
    FolderPlusIcon,
    MinusIcon,
    MoonIcon,
    PaintBrushIcon,
    PianoKeysIcon,
    PlugIcon,
    PlusIcon,
    PuzzlePieceIcon,
    SlidersHorizontalIcon,
    SpeakerHighIcon,
    XIcon,
  } from 'phosphor-svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import BackgroundCard from './BackgroundCard.svelte';
  import SettingsSection from './SettingsSection.svelte';
  import menu from '../../lib/components/optionsMenu.module.css';
  import { slide } from 'svelte/transition';
  import type { EngineBridge } from '../../lib/engine/EngineBridge';
  import type {
    AppSettings,
    AudioDevicesState,
    HostCapabilities,
    MidiTrigger,
    Tone3000Architecture,
  } from '../../lib/engine/types';
  import { TONE3000_ARCHITECTURES } from '../../lib/engine/types';
  import { ARCHITECTURE_LABELS } from '../../lib/engine/tone3000';
  import { THEME_CHOICES } from '../../lib/theme';
  import {
    HIDE_PLUGIN_DRAG_TYPE,
    hidePlugin,
    parseHidePluginDrag,
    showPlugin,
  } from '../../lib/engine/hiddenPlugins';
  import { pluginIdentityKey } from '../../lib/engine/patches';
  import type { PluginInfo } from '../../lib/engine/types';
  import {
    batchTargets,
    describeBatchOutcome,
    EMPTY_THUMBNAILS,
    type PluginThumbnailState,
  } from '../../lib/engine/pluginThumbnails';
  import type { HiddenPlugin } from '../../lib/engine/types';
  import {
    MAX_RACK_ZOOM,
    MAX_UI_SCALE,
    MIN_RACK_ZOOM,
    MIN_UI_SCALE,
    RACK_ZOOM_STEP,
    STANDBY_DEEP_DELAYS,
    STANDBY_LIGHT_DELAYS,
    STANDBY_THRESHOLDS,
    UI_SCALE_STEP,
  } from '../../lib/engine/appSettings';
  import {
    describeBackupError,
    describePutBack,
    describeRestoreOutcome,
    describeSafetyCopy,
    describeSafetyCopyKind,
    formatSafetyCopyAge,
    formatSafetyCopyTime,
    IDLE_BACKUP,
    platformSlug,
    type BackupState,
    type SafetyCopy,
  } from '../../lib/engine/backup';
  import { createReveal } from '../../lib/components/reveal.svelte';
  import Card from '../../lib/components/Card.svelte';
  import IconButton from '../../lib/components/IconButton.svelte';
  import { fileManagerName } from '../../lib/platform';
  import DropOverlay from '../../lib/components/DropOverlay.svelte';
  import CardRow from '../../lib/components/CardRow.svelte';
  import InlineConfirmRow from '../../lib/components/InlineConfirmRow.svelte';
  import RowButton from '../../lib/components/RowButton.svelte';
  import Select from '../../lib/components/Select.svelte';
  import SegmentedControl from '../../lib/components/SegmentedControl.svelte';
  import ToolbarButton from '../../lib/components/ToolbarButton.svelte';
  import ToolbarButtonGroup from '../../lib/components/ToolbarButtonGroup.svelte';
  import MidiSettingsPanel from './MidiSettingsPanel.svelte';

  interface Props {
    engine: EngineBridge;
    appSettings: AppSettings;
    onSetAppSettings: (settings: Partial<AppSettings>) => void;
    /** Which host-owned facilities exist — standalone-only rows (audio setup,
        Auto Standby, backup) hide where a DAW owns those concerns. */
    capabilities: HostCapabilities;
    /** Which OS this build runs on, for the restore dialog's note about an
        archive made on the other one. Absent on an engine older than the
        field, which simply means the note is not offered. */
    platform?: 'windows' | 'macos' | 'linux';
    /** The folders the user added to the plugin search path, absolute, in
        the order added. The engine owns the list; this only shows it. */
    pluginFolders: string[];
    /** The file extension of the older plugin format this build also loads
        (`.dll`, `.vst`, `.so`), for the Plugin folders hint; absent when the
        build loads VST3 alone. Always an extension, never a format name —
        see legacyPlugins.ts. */
    legacyExtension?: string;
    /** Which view the panel shows: the settings list, or the MIDI learn
        table it links to. Owned by ToolSidebar so it can reset to 'main'
        whenever the panel closes. */
    view: 'main' | 'midi';
    onShowMidi: () => void;
    /** Reopen the first-run audio setup — App owns the wizard itself. */
    onOpenSetup: () => void;
    onBackToMain: () => void;
    /** True while a MIDI learn outside this panel is armed. */
    otherLearnActive?: boolean;
    /** Bindable mirror of the MIDI view's armed learn — see MidiSettingsPanel. */
    midiLearning?: boolean;
  }

  let {
    engine,
    appSettings,
    onSetAppSettings,
    capabilities,
    platform,
    pluginFolders,
    legacyExtension,
    view,
    onShowMidi,
    onOpenSetup,
    onBackToMain,
    otherLearnActive = false,
    midiLearning = $bindable(false),
  }: Props = $props();

  // The accordion: one group open at a time, or none. Opening one closes the
  // other, so the panel never grows past a single group's worth of rows.
  let openSection = $state<SettingsSectionId | null>(lastOpenSection);
  function setOpenSection(next: SettingsSectionId | null) {
    openSection = lastOpenSection = next;
  }
  const toggleSection = (id: SettingsSectionId) => setOpenSection(openSection === id ? null : id);

  /** Shared text styles: the grey line under a group of rows, and the small
      caps that name a block inside an open group. */
  const hintClass =
    'px-[.6rem] pb-[.4rem] text-[.7rem] leading-[1.35] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]';
  const subheadClass =
    'px-[.6rem] pt-[.5rem] pb-[.2rem] text-[.6rem] font-semibold tracking-[.14em] text-muted uppercase';

  // Audio's summary names the device. The state is pushed on every change but
  // only requested by the wizard, so the panel asks once when it opens — the
  // same request/re-push contract as the plugin folders below.
  let audioDevices = $state.raw<AudioDevicesState | null>(null);
  onMount(() =>
    engine.subscribeAudioDevices((state) => {
      // The replay before any push is the empty placeholder: not a device
      // that failed to open, so it must not read as one.
      if (state.open || state.drivers.length > 0) audioDevices = state;
    }),
  );
  onMount(() => {
    if (capabilities.audioDevices) engine.refreshAudioDevices();
  });
  const audioSummary = $derived(
    !audioDevices
      ? ''
      : audioDevices.open
        ? audioDevices.inputDevice || audioDevices.outputDevice || audioDevices.driver
        : 'No device',
  );

  const midiBindingCount = $derived(Object.keys(appSettings.midiBindings).length);
  const midiSummary = $derived(
    midiBindingCount === 0
      ? 'No bindings'
      : `${midiBindingCount} ${midiBindingCount === 1 ? 'binding' : 'bindings'}`,
  );

  const themeLabel = $derived(
    THEME_CHOICES.find(
      (choice) => choice.theme === appSettings.theme && choice.style === appSettings.themeStyle,
    )?.label ?? '',
  );

  /** Clamp and round to the 0.05 grid the engine normalizes to — otherwise
      repeated ± clicks accumulate float error until the echo corrects them. */
  const scaleSetter = (key: 'rackZoom' | 'uiScale', min: number, max: number) => (next: number) => {
    const clamped = Math.max(min, Math.min(max, next));
    onSetAppSettings({ [key]: Math.round(clamped * 20) / 20 });
  };
  const setRackZoom = scaleSetter('rackZoom', MIN_RACK_ZOOM, MAX_RACK_ZOOM);
  const setUiScale = scaleSetter('uiScale', MIN_UI_SCALE, MAX_UI_SCALE);

  /** Typed by the architecture set, so a generation added there cannot reach
      the TONE3000 card without a line saying what it is. */
  const ARCHITECTURE_TIPS: Record<Tone3000Architecture, string> = {
    '2': 'Current Neural Amp Modeler captures',
    '1': 'Legacy captures never published as A2',
    custom: 'Captures trained on a non-standard network',
  };

  // Discrete choices rather than sliders: every write rewrites settings.json
  // over the bridge, so a dragged control would hammer it.
  const minuteOptions = (minutes: readonly number[]) =>
    minutes.map((m) => ({
      value: String(m),
      label: m < 60 ? `${m} min` : `${m / 60} h`,
    }));
  const lightDelayOptions = minuteOptions(STANDBY_LIGHT_DELAYS);
  // "Never" is the stored 0, not a separate flag — so the off state is just the
  // first choice in the same list rather than a checkbox above it.
  const deepDelayOptions = [{ value: '0', label: 'Never' }, ...minuteOptions(STANDBY_DEEP_DELAYS)];
  const thresholdOptions = STANDBY_THRESHOLDS.map((db) => ({
    value: String(db),
    label: `${db} dB`,
  }));
  const uid = $props.id();
  const standbyHintId = `${uid}-standby-hint`;
  const autoLevelHintId = `${uid}-auto-level-hint`;
  const levelBarsHintId = `${uid}-level-bars-hint`;
  const autoLevelModuleOptions = [
    { value: 'hot', label: 'Only when too hot' },
    { value: 'stage', label: 'Gain-stage every module' },
  ];
  const autoLevelLoudnessOptions = [
    { value: 'quiet', label: 'Quiet' },
    { value: 'normal', label: 'Normal' },
    { value: 'loud', label: 'Loud' },
  ];
  const deepEnabled = $derived(appSettings.standbyDeepAfterMinutes > 0);
  const lightDelayLabel = $derived(
    lightDelayOptions.find((o) => o.value === String(appSettings.standbyLightAfterMinutes))
      ?.label ?? `${appSettings.standbyLightAfterMinutes} min`,
  );

  /** How long a finished restore's line stays up before the page reloads. Long
      enough to read one sentence, short enough that nobody wonders whether the
      app has hung. */
  const RESTORE_READ_MS = 1600;

  // Auto standby's rows appear and disappear with one switch — the same
  // progressive disclosure the tool panels use, so it borrows their motion.
  const reveal = createReveal();

  // Backup and restore. The engine owns the file dialog, the archive and the
  // replacement; this reads one state stream and decides what to put on screen.
  //
  // Everything happens in this card — the confirm, the progress and the result.
  // No dialog: the whole interaction is two rows and a line of text, and a
  // modal over the entire app for that is a scrim, a scrim animation and a trip
  // to the middle of the screen to answer a question that was asked in the
  // corner. The rest of the app stays visible and usable, which is also the
  // honest picture: nothing is blocked until the OS file dialog opens.
  let backup = $state<BackupState>({ ...IDLE_BACKUP });
  let confirmRestore = $state(false);

  // The backups folder: what Back up now writes, and the safety copy every
  // restore and reset takes first, newest first — so the top row is the undo
  // of whatever happened last. Listed here so any of them can be put back; on
  // disk they sit in a folder every OS hides, which the folder button opens.
  // Collapsed to one summary row by default: most visits to Settings are not
  // about them.
  let safetyCopies = $state.raw<SafetyCopy[]>([]);
  // The clock the summary's "2 min ago" reads. Refreshed with every list push
  // and on a slow tick while the panel is open, so the age never goes stale.
  let now = $state(Date.now());
  onMount(() =>
    engine.subscribeSafetyCopies((copies) => {
      safetyCopies = copies;
      now = Date.now();
    }),
  );
  onMount(() => {
    const tick = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(tick);
  });
  let copiesOpen = $state(false);
  /** The archive whose row is showing its confirm, or null. One at a time. */
  let confirmCopy = $state<string | null>(null);
  const copyIcon = (copy: SafetyCopy) =>
    copy.kind === 'backup'
      ? ArchiveIcon
      : copy.kind === 'reset'
        ? EraserIcon
        : ArrowCounterClockwiseIcon;
  /** The folder whose Remove row is showing its confirm, or null. One at a
      time: opening another closes the first, like the delete rows elsewhere. */
  let confirmRemoveFolder = $state<string | null>(null);
  /** The last path segment, for the confirm line and the row's title — the
      whole path is on the row above it already. */
  const folderName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
  const folderHint = $derived(
    legacyExtension
      ? `Loads .vst3 and ${legacyExtension} plugins from these folders.`
      : 'Loads .vst3 plugins from these folders.',
  );
  let confirmReset = $state(false);

  // The Hidden plugins card is the drop target for a drawer plugin chip. It
  // watches the window rather than being told by the drawer, because the drag's
  // own type already says everything it needs, and it means the card asks
  // nothing of anybody while Settings is closed.
  /** A plugin chip is being dragged somewhere: the card says it can take it. */
  let hideDragActive = $state(false);
  /** That drag is over the card right now: releasing here hides the plugin. */
  let hideDragOver = $state(false);
  let hiddenCardEl = $state<HTMLElement>();
  /** Dropped on the card and waiting for the gesture to finish. See
      onWindowDragEnd. */
  let pendingHide: HiddenPlugin | null = null;

  const carriesPlugin = (e: DragEvent) =>
    e.dataTransfer?.types.includes(HIDE_PLUGIN_DRAG_TYPE) ?? false;

  /** The group that was open before a plugin drag opened Plugins, so a drag
      that ends anywhere else puts the panel back as it was. `undefined` when
      the drag opened nothing. */
  let openBeforeDrag: SettingsSectionId | null | undefined;

  async function onWindowDragStart(e: DragEvent) {
    hideDragActive = carriesPlugin(e);
    if (!hideDragActive) return;
    // The target lives in the Plugins group, so the drag opens it: a drop
    // target behind a closed heading is no target at all.
    if (openSection !== 'plugins') {
      openBeforeDrag = openSection;
      setOpenSection('plugins');
    }
    // The panel scrolls, and a highlight nobody can see highlights nothing.
    // Once now, and once more after the group has finished sliding open.
    await tick();
    hiddenCardEl?.scrollIntoView({ block: 'nearest' });
    setTimeout(() => hiddenCardEl?.scrollIntoView({ block: 'nearest' }), 200);
  }

  /** The hide lands here rather than at the drop. It takes the chip out of the
      drawer, and a drag source removed mid-gesture may never get its own
      dragend, which is the only thing that tells Rack the drag is over: the
      drawer would stay sunk. This listener is on the window, so the chip's own
      handler has already run. */
  function onWindowDragEnd() {
    hideDragActive = false;
    hideDragOver = false;
    if (pendingHide)
      onSetAppSettings({ hiddenPlugins: hidePlugin(appSettings.hiddenPlugins, pendingHide) });
    // Dropped here: stay open on the list it landed in. Anywhere else: the
    // drag was not about Settings, so the panel goes back to how it was.
    else if (openBeforeDrag !== undefined) setOpenSection(openBeforeDrag);
    openBeforeDrag = undefined;
    pendingHide = null;
  }

  function onHideDrop(e: DragEvent) {
    e.preventDefault();
    pendingHide = parseHidePluginDrag(e.dataTransfer?.getData(HIDE_PLUGIN_DRAG_TYPE) ?? '');
  }
  // The folder list is pushed once at boot, and a push is dropped while the
  // window is hidden, so the card re-asks every time it is shown — the same
  // request/re-push contract the Info panel follows for appInfo. Without it a
  // folder the engine is searching could be missing from the card for the
  // whole session.
  onMount(() => engine.refreshPluginFolders());

  // Plugin pictures: the card counts what a run would capture, so it needs the
  // plugin list and the pictures already taken. Both subscriptions replay the
  // last known state, so subscribing here costs nothing.
  let plugins = $state.raw<PluginInfo[]>([]);
  let thumbnails = $state.raw<PluginThumbnailState>(EMPTY_THUMBNAILS);
  onMount(() => engine.subscribePlugins((list) => (plugins = list)));
  onMount(() => engine.subscribePluginThumbnails((state) => (thumbnails = state)));
  const missingPictures = $derived(
    batchTargets(plugins, appSettings.hiddenPlugins, thumbnails, 'missing'),
  );
  const allPictures = $derived(batchTargets(plugins, appSettings.hiddenPlugins, thumbnails, 'all'));
  const pictureBatch = $derived(thumbnails.batch);
  /** Which picture of the run is being taken now, counting from 1. */
  const batchPosition = $derived(
    Math.min(
      pictureBatch.captured + pictureBatch.failed + pictureBatch.skipped + 1,
      pictureBatch.total,
    ),
  );
  const pluginsSummary = $derived.by(() => {
    if (pictureBatch.running) return `Pictures ${batchPosition} of ${pictureBatch.total}`;
    const folders = pluginFolders.length;
    const hidden = appSettings.hiddenPlugins.length;
    return (
      [
        folders > 0 && `${folders} ${folders === 1 ? 'folder' : 'folders'}`,
        hidden > 0 && `${hidden} hidden`,
      ]
        .filter(Boolean)
        .join(' · ') || 'Standard folders'
    );
  });
  let confirmRetakeAll = $state(false);
  onMount(() =>
    engine.subscribeBackup((state) => {
      backup = state;
      // A restored machine has to reload: the engine has replaced
      // working-rack.json and settings.json under this page, and JuceEngine's
      // boot is what reads them. Owed from the moment the files land rather
      // than from a click — until it happens the page shows the rack and the
      // preferences of the installation the archive replaced, and its own
      // writes are suppressed. So it is taken automatically, after just long
      // enough to read the line saying what arrived.
      if (state.action === 'restore' && state.phase === 'done')
        setTimeout(() => location.reload(), RESTORE_READ_MS);
    }),
  );

  // A file dialog is open or an archive is being read: both rows go quiet
  // rather than queueing a second run behind the first.
  const busy = $derived(backup.phase === 'choosing' || backup.phase === 'working');
  const restored = $derived(backup.action === 'restore' && backup.phase === 'done');
  // A reset rides the same stream but reports in its own card, so the Backup
  // card keeps its standing description while one is in flight or has failed.
  const resetting = $derived(backup.action === 'reset' && backup.phase === 'working');
  const resetFailed = $derived(backup.action === 'reset' && backup.phase === 'failed');

  /** The one line under the rows. It is the card's whole feedback channel, so
      it carries the standing description as well as every outcome — one line
      that changes rather than a line that appears, which would make the card
      grow and shrink under the pointer. */
  const statusLine = $derived.by(() => {
    if (backup.action === 'reset')
      return 'Rigs, patches, songs and settings, in one file. Plugins and downloaded captures are not included.';
    if (backup.phase === 'choosing') return 'Choose a backup…';
    if (backup.phase === 'working')
      return backup.action === 'backup' ? 'Backing up…' : 'Restoring…';
    if (backup.phase === 'failed') return describeBackupError(backup.error);
    if (restored) return describeRestoreOutcome(backup, platformSlug(platform)) + ' Reloading…';
    if (backup.action === 'backup' && backup.phase === 'done') {
      const { rigs, patches } = backup.counts;
      return `Backed up ${rigs} ${rigs === 1 ? 'rig' : 'rigs'} and ${patches} ${patches === 1 ? 'patch' : 'patches'}.`;
    }
    return 'Rigs, patches, songs and settings, in one file. Plugins and downloaded captures are not included.';
  });

  /** The Backup heading: what is going on, or when the last backup was made
      — the one fact worth knowing without opening the group. */
  const backupSummary = $derived.by(() => {
    if (backup.action !== 'reset') {
      if (busy) return statusLine;
      if (backup.phase === 'failed') return 'Failed';
    }
    const newest = safetyCopies.find((copy) => copy.kind === 'backup');
    return newest ? formatSafetyCopyAge(newest, now) : 'None yet';
  });

  // And taken at once if the panel closes before that pause is up, rather than
  // leaving the app running against a disk it no longer matches.
  onDestroy(() => {
    if (backup.action === 'restore' && backup.phase === 'done') location.reload();
  });

  const setTheme = (value: string) => {
    const choice = THEME_CHOICES.find((option) => option.value === value);
    if (choice) onSetAppSettings({ theme: choice.theme, themeStyle: choice.style });
  };
  const setBindings = (settings: { midiBindings: Record<string, MidiTrigger> }) =>
    onSetAppSettings(settings);
</script>

<svelte:window ondragstart={onWindowDragStart} ondragend={onWindowDragEnd} />

{#if view === 'midi'}
  <!-- Full height, so the MIDI view's binding lists can flex into whatever the
       sidebar leaves them rather than running at their natural length. -->
  <div class="flex h-full min-h-0 flex-col">
    <!-- The back row carries the view's identity: where you are, and the one
         way out that isn't Esc. -->
    <button
      type="button"
      class="flex w-full flex-none cursor-pointer items-center gap-[.4rem] px-[.6rem] pt-2 pb-0 text-left text-[.8rem] font-medium text-[color-mix(in_srgb,var(--color-ink)_80%,transparent)] hover:bg-[color-mix(in_srgb,var(--color-ink)_7%,transparent)] hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      onclick={onBackToMain}
    >
      <CaretLeftIcon size={14} aria-hidden="true" />
      MIDI
    </button>
    <MidiSettingsPanel
      {engine}
      midiDevicesAvailable={capabilities.midiDevices}
      midiBindings={appSettings.midiBindings}
      onSetAppSettings={setBindings}
      {otherLearnActive}
      bind:midiLearning
    />
  </div>
{:else}
  <!-- One accordion: every group of settings is a single heading that says
       what it is set to, and opens in place, one at a time. Closed, the panel
       is a short list of answers that fits without scrolling; the one group
       someone came to change opens where it stands. -->
  <div class="flex flex-col gap-[.5rem] px-[.6rem] pt-2 pb-[.6rem]">
    <!-- Still the fused −/readout/+ group, so the readout stays the click
         that returns to 100%. One shape for both scales: the rack's zoom and
         the chrome's (toolbar + sidebar + status bar as one setting). `name`
         is the full spoken phrase for screen readers and tooltips. -->
    {#snippet scaleRow(
      label: string,
      name: string,
      value: number,
      min: number,
      max: number,
      step: number,
      apply: (next: number) => void,
    )}
      <CardRow {label} class="font-sans text-[.8rem] font-medium">
        <ToolbarButtonGroup label={name}>
          <ToolbarButton
            size="sm"
            iconOnly
            label={`Decrease ${name}`}
            disabled={value <= min}
            onclick={() => apply(value - step)}
          >
            <MinusIcon size={14} weight="bold" />
          </ToolbarButton>
          <ToolbarButton
            size="sm"
            label={`Reset ${name} to 100%. Currently ${Math.round(value * 100)}%`}
            tip={`Reset ${name} to 100%`}
            tipPlacement="left"
            class="min-w-[3.4rem] font-mono text-[0.72rem] font-bold tabular-nums"
            onclick={() => apply(1)}
          >
            {Math.round(value * 100)}%
          </ToolbarButton>
          <ToolbarButton
            size="sm"
            iconOnly
            label={`Increase ${name}`}
            disabled={value >= max}
            onclick={() => apply(value + step)}
          >
            <PlusIcon size={14} weight="bold" />
          </ToolbarButton>
        </ToolbarButtonGroup>
      </CardRow>
    {/snippet}
    {#snippet levelsSummary()}
      {#if appSettings.autoLevel}
        <span
          class="size-[.4rem] flex-none rounded-full bg-accent shadow-[0_0_6px_var(--color-accent)]"
          aria-hidden="true"
        ></span>
        <span class="truncate">Auto</span>
      {:else}
        <span class="truncate">Manual</span>
      {/if}
    {/snippet}
    <Card>
      <!-- First, and named for the question rather than for the dialog: this
           is the one every player has to answer. In a DAW it does not exist —
           the host owns the audio device — while MIDI stays: bindings still
           work there. -->
      {#if capabilities.audioDevices}
        <SettingsSection
          label="Audio"
          icon={PlugIcon}
          summary={audioSummary}
          warn={audioDevices !== null && !audioDevices.open}
          open={openSection === 'audio'}
          onToggle={() => toggleSection('audio')}
        >
          <RowButton class="gap-2 rounded-none text-[.8rem]" onclick={onOpenSetup}>
            <PlugIcon size={15} aria-hidden="true" />
            Audio setup…
          </RowButton>
          <RowButton
            class="gap-2 rounded-none text-[.8rem]"
            onclick={() => engine.openAudioSettings()}
          >
            <SlidersHorizontalIcon size={15} aria-hidden="true" />
            Advanced audio…
          </RowButton>
        </SettingsSection>
      {/if}
      <!-- A link, not a toggle: the binding tables need the panel's full
           height, so MIDI keeps a view of its own. -->
      <SettingsSection
        label="MIDI"
        icon={PianoKeysIcon}
        summary={midiSummary}
        onToggle={onShowMidi}
      />
      <!-- Levels: auto level and the module level bars (features/levels). On
           both hosts — the trims are part of the rig wherever it runs; only
           the output limiter is the standalone's, and its line says so. -->
      <SettingsSection
        label="Levels"
        icon={SpeakerHighIcon}
        summary={levelsSummary}
        open={openSection === 'levels'}
        onToggle={() => toggleSection('levels')}
      >
        <button
          type="button"
          role="switch"
          aria-checked={appSettings.autoLevel}
          aria-label="Auto level"
          aria-describedby={autoLevelHintId}
          class="flex w-full cursor-pointer items-center gap-3 px-[.6rem] py-[.4rem] text-left outline-none [transition:var(--ctl-transition)] hover:bg-control-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
          onclick={() => onSetAppSettings({ autoLevel: !appSettings.autoLevel })}
        >
          <span class="flex min-w-0 flex-1 flex-col gap-[.1rem]">
            <span class="text-[.8rem] font-medium text-control-body">Auto level</span>
            <span
              id={autoLevelHintId}
              class="text-[.7rem] leading-[1.35] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
            >
              After every change to the chain, play for a few seconds and the whole chain is
              levelled at once.
            </span>
          </span>
          <span class={menu.switch} aria-hidden="true"></span>
        </button>
        <CardRow label="After a change" class="font-sans text-[.8rem] font-medium">
          <Select
            options={autoLevelModuleOptions}
            value={appSettings.autoLevelModules}
            filterable={false}
            size="sm"
            variant="plain"
            class="h-[1.65rem] min-w-[9.5rem]"
            aria-label="How auto level sets the modules after a change to the chain"
            onSelect={(value) =>
              onSetAppSettings({ autoLevelModules: value === 'stage' ? 'stage' : 'hot' })}
          />
        </CardRow>
        <CardRow label="Loudness" class="font-sans text-[.8rem] font-medium">
          <Select
            options={autoLevelLoudnessOptions}
            value={appSettings.autoLevelLoudness}
            filterable={false}
            size="sm"
            variant="plain"
            class="h-[1.65rem] min-w-[5.5rem]"
            aria-label="Output loudness auto level aims at"
            onSelect={(value) =>
              onSetAppSettings({
                autoLevelLoudness: value === 'quiet' || value === 'loud' ? value : 'normal',
              })}
          />
        </CardRow>
        <button
          type="button"
          role="switch"
          aria-checked={appSettings.moduleLevelBars}
          aria-label="Level bars on cards"
          aria-describedby={levelBarsHintId}
          class="flex w-full cursor-pointer items-center gap-3 px-[.6rem] py-[.4rem] text-left outline-none [transition:var(--ctl-transition)] hover:bg-control-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
          onclick={() => onSetAppSettings({ moduleLevelBars: !appSettings.moduleLevelBars })}
        >
          <span class="flex min-w-0 flex-1 flex-col gap-[.1rem]">
            <span class="text-[.8rem] font-medium text-control-body">Level bars on cards</span>
            <span
              id={levelBarsHintId}
              class="text-[.7rem] leading-[1.35] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
            >
              Off: a card shows its level on hover, and a CLIP badge when it clips.
            </span>
          </span>
          <span class={menu.switch} aria-hidden="true"></span>
        </button>
        <p class={hintClass}>
          LEVEL on the status bar gain-stages every module of the rig at once: quiet ones up to
          unity, boosts kept until their peaks reach −6 dBFS.
        </p>
        {#if capabilities.outputLimiter}
          <p class={hintClass}>The output limiter holds every peak under −1 dBFS. Always on.</p>
        {/if}
      </SettingsSection>
      <!-- Auto Standby. Named after the amp switch it behaves like, and off by
           default: nothing may silence or unload a rig on stage unless the user
           asked for it.

           One switch over three uniform rows. Unloading is a delay like the
           others with "Never" as its off value — which is exactly how the
           setting is stored — so it needs no switch of its own. The rows are
           dropped rather than dimmed when the switch is off: three delays that
           govern nothing are noise, and their appearing *is* the feedback that
           the switch took.

           Gated away in a DAW: suspension is the host's business (offline
           render, freeze), and controls that govern nothing are noise. -->
      {#if capabilities.autoStandby}
        {#snippet standbySummary()}
          {#if appSettings.standbyEnabled}
            <span
              class="size-[.4rem] flex-none rounded-full bg-accent shadow-[0_0_6px_var(--color-accent)]"
              aria-hidden="true"
            ></span>
            <span class="truncate">After {lightDelayLabel}</span>
          {:else}
            <span class="truncate">Off</span>
          {/if}
        {/snippet}
        <SettingsSection
          label="Auto standby"
          icon={MoonIcon}
          summary={standbySummary}
          open={openSection === 'standby'}
          onToggle={() => toggleSection('standby')}
        >
          <button
            type="button"
            role="switch"
            aria-checked={appSettings.standbyEnabled}
            aria-label="Auto standby"
            aria-describedby={standbyHintId}
            class="flex w-full cursor-pointer items-center gap-3 px-[.6rem] py-[.4rem] text-left outline-none [transition:var(--ctl-transition)] hover:bg-control-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
            onclick={() => onSetAppSettings({ standbyEnabled: !appSettings.standbyEnabled })}
          >
            <span class="flex min-w-0 flex-1 flex-col gap-[.1rem]">
              <!-- The heading already names the feature; this row is its on/off. -->
              <span class="text-[.8rem] font-medium text-control-body">On</span>
              <span
                id={standbyHintId}
                class="text-[.7rem] leading-[1.35] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
              >
                Saves CPU and RAM while the guitar is quiet.
              </span>
            </span>
            <span class={menu.switch} aria-hidden="true"></span>
          </button>
          {#if appSettings.standbyEnabled}
            <div transition:slide={reveal.slide()}>
              <CardRow label="Suspend after" class="font-sans text-[.8rem] font-medium">
                <Select
                  options={lightDelayOptions}
                  value={String(appSettings.standbyLightAfterMinutes)}
                  filterable={false}
                  size="sm"
                  variant="plain"
                  class="h-[1.65rem] min-w-[5.5rem]"
                  aria-label="Suspend the rig after"
                  onSelect={(value) =>
                    onSetAppSettings({ standbyLightAfterMinutes: Number(value) })}
                />
              </CardRow>
              <CardRow label="Wake above" class="font-sans text-[.8rem] font-medium">
                <Select
                  options={thresholdOptions}
                  value={String(appSettings.standbyWakeThresholdDb)}
                  filterable={false}
                  size="sm"
                  variant="plain"
                  class="h-[1.65rem] min-w-[5.5rem]"
                  aria-label="Wake when the input rises above"
                  onSelect={(value) => onSetAppSettings({ standbyWakeThresholdDb: Number(value) })}
                />
              </CardRow>
              <CardRow label="Unload plugins" class="font-sans text-[.8rem] font-medium">
                <Select
                  options={deepDelayOptions}
                  value={String(appSettings.standbyDeepAfterMinutes)}
                  filterable={false}
                  size="sm"
                  variant="plain"
                  class="h-[1.65rem] min-w-[5.5rem]"
                  aria-label="Unload the plugins after"
                  onSelect={(value) => onSetAppSettings({ standbyDeepAfterMinutes: Number(value) })}
                />
              </CardRow>
              <!-- Shown only once unloading is actually on: it is the one part
                   of this feature with a cost. -->
              {#if deepEnabled}
                <p class={['mt-[-.25rem]', hintClass]} transition:slide={reveal.slide()}>
                  Waking then reloads the rig, which takes a moment.
                </p>
              {/if}
            </div>
          {/if}
        </SettingsSection>
      {/if}
      <!-- Plugins: where they are found, which are hidden, and their pictures.
           Not capability-gated as a whole — a DAW-hosted Plectrify loads
           plugins too, and the folder list and hidden list are shared through
           the data root like everything else. -->
      <SettingsSection
        label="Plugins"
        icon={PuzzlePieceIcon}
        summary={pluginsSummary}
        open={openSection === 'plugins'}
        onToggle={() => toggleSection('plugins')}
      >
        <!-- Folders. The engine already searches the standard folders of this
             OS; this is for everything an installer put elsewhere. The page
             names no path in either direction: Add opens the OS folder picker
             on the engine's side, and Remove hands back a path the engine
             pushed. -->
        <p class={subheadClass}>Folders</p>
        {#each pluginFolders as folder (folder)}
          {#if confirmRemoveFolder === folder}
            <InlineConfirmRow
              message={`Stop searching "${folderName(folder)}"? Its plugins leave the drawer.`}
              confirmLabel="Remove"
              onConfirm={() => {
                confirmRemoveFolder = null;
                engine.removePluginFolder(folder);
              }}
              onCancel={() => (confirmRemoveFolder = null)}
            />
          {:else}
            <div class="flex items-center gap-1 py-0.5 pr-1 pl-[.6rem]" title={folder}>
              <span class="min-w-0 flex-1 truncate font-mono text-[.72rem] text-ink/80">
                {folder}
              </span>
              <ToolbarButton
                size="sm"
                iconOnly
                label={`Remove folder ${folderName(folder)}`}
                onclick={() => (confirmRemoveFolder = folder)}
              >
                <XIcon size={13} weight="bold" />
              </ToolbarButton>
            </div>
          {/if}
        {/each}
        <RowButton class="gap-2 rounded-none text-[.8rem]" onclick={() => engine.addPluginFolder()}>
          <FolderPlusIcon size={15} aria-hidden="true" />
          Add folder…
        </RowButton>
        <p class={hintClass}>
          {pluginFolders.length === 0
            ? 'The standard plugin folders for your OS are always searched.'
            : folderHint}
        </p>

        <!-- Hidden plugins: the list a drawer plugin chip is dragged onto, and
             the one way back. A drag of a plugin opens this group by itself
             (see onWindowDragStart), so the target is there wherever the panel
             was. Bringing one back is undone as cheaply as it was done, so no
             confirm. Entries print from what is stored rather than from the
             plugin list, so one whose plugin has since been uninstalled can
             still be taken off. -->
        <div class="relative border-t border-control-edge-hair" bind:this={hiddenCardEl}>
          <p class={subheadClass}>
            Hidden{#if appSettings.hiddenPlugins.length > 0}<span
                class="ml-[.4rem] tracking-normal tabular-nums"
                >{appSettings.hiddenPlugins.length}</span
              >{/if}
          </p>
          <!-- Only the rows give way, so the hint stays in sight however much a
               scan found that nobody wants in a guitar chain. -->
          <div class="max-h-36 overflow-y-auto">
            {#each appSettings.hiddenPlugins as plugin (pluginIdentityKey(plugin.name, plugin.format))}
              <div class="flex items-center gap-1 py-0.5 pr-1 pl-[.6rem]" title={plugin.name}>
                <span class="min-w-0 flex-1 truncate text-[.8rem] text-ink/80">{plugin.name}</span>
                {#if plugin.format === 'legacy' && legacyExtension}
                  <span
                    class="flex-none rounded-sm border border-ink/15 px-1 font-mono text-[.6rem] leading-[1.3] text-muted"
                    >{legacyExtension}</span
                  >
                {/if}
                <ToolbarButton
                  size="sm"
                  iconOnly
                  label={`Show ${plugin.name} in the drawer again`}
                  onclick={() =>
                    onSetAppSettings({
                      hiddenPlugins: showPlugin(appSettings.hiddenPlugins, plugin),
                    })}
                >
                  <XIcon size={13} weight="bold" />
                </ToolbarButton>
              </div>
            {/each}
          </div>
          <p class={hintClass}>
            Drag a plugin here from the drawer to hide it. Rigs and patches using it keep working.
          </p>
          {#if hideDragActive}
            <DropOverlay
              over={hideDragOver}
              style="--drop-overlay-radius: var(--radius-control-sm)"
              ondragenter={() => (hideDragOver = true)}
              ondragleave={() => (hideDragOver = false)}
              ondragover={(e) => e.preventDefault()}
              ondrop={onHideDrop}
            >
              <EyeSlashIcon size={13} weight="bold" />
              Hide
            </DropOverlay>
          {/if}
        </div>

        <!-- Pictures: the drawer's pictures, taken in one run rather than one
             editor at a time. Each plugin is loaded and its editor shown for a
             moment, so the hint says so before anyone starts it, and a run can
             be stopped. Standalone only (HostCapabilities.thumbnailBatch): in a
             DAW a plugin whose editor crashes takes the session with it. -->
        {#if capabilities.thumbnailBatch}
          <div class="border-t border-control-edge-hair">
            <p class={subheadClass}>Pictures</p>
            {#if pictureBatch.running}
              <div class="flex items-center gap-2 py-0.5 pr-1 pl-[.6rem]">
                <span class="min-w-0 flex-1 truncate text-[.8rem] text-ink/80" role="status">
                  {pictureBatch.stopped
                    ? 'Stopping…'
                    : `${batchPosition} of ${pictureBatch.total}${pictureBatch.current ? `: ${pictureBatch.current}` : ''}`}
                </span>
                <ToolbarButton
                  size="sm"
                  label="Stop"
                  disabled={pictureBatch.stopped}
                  onclick={() => engine.stopPluginThumbnailBatch()}
                >
                  <StopIcon size={13} weight="bold" />
                  Stop
                </ToolbarButton>
              </div>
            {:else if confirmRetakeAll}
              <InlineConfirmRow
                message={`Retake all ${allPictures.length} pictures? Images you chose are replaced too.`}
                confirmLabel="Retake"
                onConfirm={() => {
                  confirmRetakeAll = false;
                  engine.captureAllPluginThumbnails(allPictures);
                }}
                onCancel={() => (confirmRetakeAll = false)}
              />
            {:else}
              <RowButton
                class="gap-2 rounded-none text-[.8rem]"
                disabled={missingPictures.length === 0}
                onclick={() => engine.captureAllPluginThumbnails(missingPictures)}
              >
                <CameraIcon size={15} aria-hidden="true" />
                {missingPictures.length === 0
                  ? 'Every plugin has a picture'
                  : `Take missing pictures (${missingPictures.length})`}
              </RowButton>
              <RowButton
                class="gap-2 rounded-none text-[.8rem]"
                disabled={allPictures.length === 0}
                onclick={() => (confirmRetakeAll = true)}
              >
                <ArrowCounterClockwiseIcon size={15} aria-hidden="true" />
                Retake all pictures ({allPictures.length})
              </RowButton>
            {/if}
            <p class={hintClass}>
              {#if pictureBatch.finished && !pictureBatch.running}
                {describeBatchOutcome(pictureBatch)}
              {:else}
                Each plugin opens in its own window for about two seconds. Keep those windows
                uncovered until the run ends.
              {/if}
              {#if pictureBatch.crashed.length > 0}
                Skipped because Plectrify closed while their editor was open: {pictureBatch.crashed.join(
                  ', ',
                )}. Taking one's picture from its module brings it back.
              {/if}
            </p>
          </div>
        {/if}
      </SettingsSection>
      <SettingsSection
        label="Appearance"
        icon={PaintBrushIcon}
        summary={themeLabel}
        open={openSection === 'appearance'}
        onToggle={() => toggleSection('appearance')}
      >
        <!-- One choice of four rather than two controls: the themes are named
             as a whole (Classic dark, Modern light), and a dropdown keeps the
             names readable in the panel's width, where four segments would not. -->
        <CardRow label="Theme" class="font-sans text-[.8rem] font-medium">
          <Select
            options={[...THEME_CHOICES]}
            value={`${appSettings.themeStyle}-${appSettings.theme}`}
            filterable={false}
            size="sm"
            variant="plain"
            class="h-[1.65rem] min-w-[7.5rem]"
            aria-label="Theme"
            onSelect={setTheme}
          />
        </CardRow>
        {@render scaleRow(
          'Rack zoom',
          'rack zoom',
          appSettings.rackZoom,
          MIN_RACK_ZOOM,
          MAX_RACK_ZOOM,
          RACK_ZOOM_STEP,
          setRackZoom,
        )}
        {@render scaleRow(
          'Interface zoom',
          'interface zoom',
          appSettings.uiScale,
          MIN_UI_SCALE,
          MAX_UI_SCALE,
          UI_SCALE_STEP,
          setUiScale,
        )}
        <!-- Pictures on the module cards (#84): a TONE3000 tone's photo, or
             the plugin's drawer picture. Per module lets each module's own
             menu decide; Show all and Hide all override every module without
             changing what it chose, so Per module brings those choices back.
             The choice at full width under its label: three two-word options
             beside a row label wrapped onto two lines and cut the label short. -->
        <p class="px-[.6rem] pt-[.35rem] pb-[.3rem] text-[.8rem] font-medium text-control-body">
          Rack pictures
        </p>
        <div class="px-[.6rem]">
          <SegmentedControl
            label="Rack pictures"
            fill
            value={appSettings.rackPictures}
            options={[
              { value: 'perModule', label: 'Per module', class: 'whitespace-nowrap' },
              { value: 'showAll', label: 'Show all', class: 'whitespace-nowrap' },
              { value: 'hideAll', label: 'Hide all', class: 'whitespace-nowrap' },
            ]}
            onSelect={(value) => onSetAppSettings({ rackPictures: value })}
          />
        </div>
        <p class={['pt-[.3rem]', hintClass]}>
          Per module lets each module's menu decide. Show all and Hide all override it.
        </p>
      </SettingsSection>
      <!-- What sits behind the rack (issue #92): beside Appearance, since both
           are about how the rack looks, but a group of its own — its pictures,
           effects and sliders are longer than everything else here together. -->
      <BackgroundCard
        {engine}
        {appSettings}
        {onSetAppSettings}
        open={openSection === 'background'}
        onToggle={() => toggleSection('background')}
      />
      <!-- TONE3000's Select flow lists one model architecture at a time, so a
           tone only ever published as A1 or Custom cannot be found while
           browsing for A2. Here rather than beside each Browse button because
           it is a standing preference, not a per-trip choice — and there are
           several Browse buttons. Takes effect on the next Browse: the engine
           rebuilds the window, since an open one is already showing the other
           catalogue. -->
      <SettingsSection
        label="TONE3000"
        icon={CloudArrowDownIcon}
        summary={`${ARCHITECTURE_LABELS[appSettings.tone3000Architecture]} models`}
        open={openSection === 'tone3000'}
        onToggle={() => toggleSection('tone3000')}
      >
        <CardRow label="Browse models" class="font-sans text-[.8rem] font-medium">
          <SegmentedControl
            label="TONE3000 model architecture"
            value={appSettings.tone3000Architecture}
            options={TONE3000_ARCHITECTURES.map((value) => ({
              value,
              label: ARCHITECTURE_LABELS[value],
              tip: ARCHITECTURE_TIPS[value],
            }))}
            onSelect={(value) => onSetAppSettings({ tone3000Architecture: value })}
          />
        </CardRow>
        <p class={['mt-[-.15rem]', hintClass]}>
          A1 finds older captures that were never published as A2, Custom those trained on a
          non-standard network.
        </p>
      </SettingsSection>
      <!-- Backup. Last, because it is the group nobody opens Settings to reach
           until the day they need it — and the only one that can undo
           everything above it.

           Gated away in a DAW: a session's rack rides the project document, so
           an archive of the *global* rigs and settings is not what that
           session owns, and a restore would replace them under every other
           instance at once. -->
      {#if capabilities.backup}
        <SettingsSection
          label="Backup"
          icon={ArchiveIcon}
          summary={backupSummary}
          warn={backup.phase === 'failed' && !resetFailed}
          open={openSection === 'backup'}
          onToggle={() => toggleSection('backup')}
        >
          <RowButton
            class="gap-2 rounded-none text-[.8rem]"
            disabled={busy}
            onclick={() => engine.createBackup()}
          >
            <ArchiveIcon size={15} aria-hidden="true" />
            Back up now
          </RowButton>
          <!-- The confirm takes over the row it belongs to, so what is about
               to be replaced stays on screen above it and the row's own action
               cannot be hit mid-confirm. For a backup from somewhere else
               (another computer); the folder's own are put back below. -->
          {#if confirmRestore}
            <InlineConfirmRow
              stacked
              message="Replace your rigs, patches, songs and settings with a backup's? A copy of what is here now is saved first."
              confirmLabel="Replace…"
              onConfirm={() => {
                confirmRestore = false;
                engine.restoreBackup();
              }}
              onCancel={() => (confirmRestore = false)}
            />
          {:else}
            <RowButton
              class="gap-2 rounded-none text-[.8rem]"
              disabled={busy}
              onclick={() => (confirmRestore = true)}
            >
              <ArrowCounterClockwiseIcon size={15} aria-hidden="true" />
              Restore from file…
            </RowButton>
          {/if}
          <!-- Directly under the two rows it reports on: below the list it
               read as if it were about the backups there. -->
          <p
            class={[
              'px-[.6rem] pb-[.4rem] text-[.7rem] leading-[1.35]',
              backup.phase === 'failed' && !resetFailed
                ? 'text-warn'
                : 'text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]',
            ]}
            role="status"
            title={backup.path || undefined}
          >
            {statusLine}
          </p>
          <!-- The backups folder, collapsed to one summary row: how many, and
               what the newest is and how long ago. Open, one row each, newest
               first, leading with when it was taken; "Put back" shows on hover
               so it is plain what a click does, and the click asks first, as
               Restore does. Putting one back is a restore, with its own safety
               copy first. The folder button sits beside the summary rather
               than inside it: a button in a button is invalid. -->
          {#if safetyCopies.length > 0}
            <div class="flex items-center border-t border-control-edge-hair pr-[.4rem]">
              <RowButton
                class="gap-2 rounded-none text-[.8rem]"
                aria-expanded={copiesOpen}
                onclick={() => {
                  copiesOpen = !copiesOpen;
                  confirmCopy = null;
                  now = Date.now();
                }}
              >
                <CaretRightIcon
                  size={12}
                  aria-hidden="true"
                  class={[
                    'mx-[.1rem] shrink-0 text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)] transition-transform',
                    copiesOpen && 'rotate-90',
                  ]}
                />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate"
                    >Backups <span class="text-[.72rem] text-muted tabular-nums"
                      >· {safetyCopies.length}</span
                    ></span
                  >
                  <span
                    class="truncate text-[.7rem] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
                  >
                    Newest: {describeSafetyCopyKind(safetyCopies[0]).toLowerCase()}, {formatSafetyCopyAge(
                      safetyCopies[0],
                      now,
                    )}
                  </span>
                </span>
              </RowButton>
              <IconButton
                label="Open the backups folder"
                tip="Open the backups folder in {fileManagerName}"
                onclick={() => engine.revealSafetyCopies()}
              >
                <FolderOpenIcon size={14} aria-hidden="true" />
              </IconButton>
            </div>
            {#if copiesOpen}
              <div transition:slide={reveal.slide()}>
                {#each safetyCopies as copy (copy.id)}
                  {#if confirmCopy === copy.id}
                    <InlineConfirmRow
                      stacked
                      message={describePutBack(copy, now)}
                      confirmLabel="Put back"
                      onConfirm={() => {
                        confirmCopy = null;
                        engine.restoreSafetyCopy(copy.id);
                      }}
                      onCancel={() => (confirmCopy = null)}
                    />
                  {:else}
                    {@const Icon = copyIcon(copy)}
                    <RowButton
                      class="group gap-2 rounded-none pl-[1.85rem] text-[.8rem]"
                      disabled={busy}
                      onclick={() => (confirmCopy = copy.id)}
                    >
                      <Icon
                        size={13}
                        aria-hidden="true"
                        class="shrink-0 text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
                      />
                      <span class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate">{formatSafetyCopyTime(copy, now)}</span>
                        <span
                          class="truncate text-[.7rem] text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]"
                        >
                          {describeSafetyCopy(copy)}
                        </span>
                      </span>
                      <span
                        class="hidden shrink-0 text-[.72rem] font-medium text-accent group-hover:inline group-focus-visible:inline group-disabled:hidden"
                      >
                        Put back
                      </span>
                    </RowButton>
                  {/if}
                {/each}
                <p class={['pt-[.15rem] pl-[1.85rem]', hintClass]}>
                  Back up now saves here, and a safety copy is taken before every restore and reset.
                  Your backups stay; the newest 50 safety copies are kept.
                </p>
              </div>
            {/if}
          {/if}
        </SettingsSection>
      {/if}
    </Card>
    <!-- Reset. Apart from the list, under it, so the one action in Settings
         that erases everything is never a row among the ones that only change
         a preference — and red, so it reads as that before it is read. Its
         confirm says what goes and what stays; the line under it appears only
         while a reset is under way or has failed.

         Gated with Backup and for the same reason: the data root is global,
         and erasing it from inside a DAW would pull it out from under every
         other instance in the session. -->
    {#if capabilities.backup}
      <Card>
        {#if confirmReset}
          <InlineConfirmRow
            stacked
            message="Erase every rig, patch, song and setting, delete the loop recordings, forget the audio setup and sign out of TONE3000? Plectrify restarts as a fresh install. Rigs, patches, songs and settings are backed up first; loop recordings and the audio setup are not. Installed plugins and downloaded captures stay."
            confirmLabel="Reset & restart"
            onConfirm={() => {
              confirmReset = false;
              engine.resetApp();
            }}
            onCancel={() => (confirmReset = false)}
          />
        {:else}
          <RowButton
            class="gap-2 rounded-none text-[.8rem] text-warn enabled:hover:text-warn"
            disabled={busy}
            onclick={() => (confirmReset = true)}
          >
            <EraserIcon size={15} aria-hidden="true" />
            Reset Plectrify…
          </RowButton>
        {/if}

        <!-- Always in the document, so a screen reader hears it fill; padded
             only while it has something to say. -->
        <p
          class={[
            'px-[.6rem] text-[.7rem] leading-[1.35]',
            (resetting || resetFailed) && 'pb-[.4rem]',
            resetFailed
              ? 'text-warn'
              : 'text-[color-mix(in_srgb,var(--color-ink)_45%,transparent)]',
          ]}
          role="status"
        >
          {#if resetting}
            Restarting…
          {:else if resetFailed}
            {describeBackupError(backup.error)}{backup.detail ? ` ${backup.detail}` : ''}
          {/if}
        </p>
      </Card>
    {/if}
  </div>
{/if}
