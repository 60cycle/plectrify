<script lang="ts" module>
  /** Which heading was open when the panel last closed, so Packages reopens
      where it was left for the rest of the session — Settings' rule, for the
      same reason: it is where the user was looking, not a preference. */
  let lastOpenSection: string | null = null;
</script>

<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import {
    ArrowCircleUpIcon,
    ArrowSquareOutIcon,
    CheckIcon,
    CloudIcon,
    DownloadSimpleIcon,
    FireIcon,
    FunnelIcon,
    GiftIcon,
    GlobeIcon,
    PackageIcon,
    RepeatIcon,
    ScalesIcon,
    SpeakerHifiIcon,
    TrashIcon,
    WaveformIcon,
    WavesIcon,
    XIcon,
  } from 'phosphor-svelte';
  import type { EngineBridge } from '../../lib/engine/EngineBridge';
  import type { Patch, PluginInfo, RackModule } from '../../lib/engine/types';
  import { packageDrawerItems } from '../../lib/engine/drawerGroups';
  import { revealPackageInDrawer } from '../drawer/reveal';
  import { onPanelRevealRequest } from './reveal';
  import {
    EMPTY_CATALOGUE_STATE,
    bundlePendingBytes,
    bundlePendingIds,
    describeInstallError,
    groupByCategory,
    pendingDownloadBytes,
    pendingInstallIds,
    queueInstallRows,
    reduceInstallProgress,
    resolveInstallIds,
    runProgress,
    settleInstallRun,
    type CatalogueBundle,
    type CatalogueLink,
    type CatalogueState,
    type InstallRunState,
    type InstallStage,
  } from '../../lib/engine/catalogue';
  import {
    foldPackages,
    packageSections,
    sectionIcon,
    sectionSummary,
    unitFor,
    unitInstalledIds,
    unitMembers,
    unitRetryIds,
    unitStatus,
    type PackageSection,
    type PackageUnit,
    type SectionIcon,
  } from '../../lib/engine/packageSections';
  import AccordionSection from '../../lib/components/AccordionSection.svelte';
  import Button from '../../lib/components/Button.svelte';
  import Card from '../../lib/components/Card.svelte';
  import IconButton from '../../lib/components/IconButton.svelte';
  import InlineConfirmRow from '../../lib/components/InlineConfirmRow.svelte';
  import RowButton from '../../lib/components/RowButton.svelte';
  import { tooltip } from '../../lib/components/tooltip.svelte';
  import { noteCatalogueArrived, refreshPhase } from './refreshState.svelte';

  interface Props {
    engine: EngineBridge;
  }

  let { engine }: Props = $props();

  let catalogue = $state<CatalogueState>(EMPTY_CATALOGUE_STATE);
  /** Live per-row progress from the event stream, reconciled against
      `catalogue` (which is disk truth) whenever a run ends. */
  let run = $state<InstallRunState>({});
  // What an installed package actually put in the module drawer, and the live
  // chain: the first says whether a row's name leads anywhere, the second
  // whether removing it has consequences worth stating before the click.
  let patches = $state<Patch[]>([]);
  let plugins = $state<PluginInfo[]>([]);
  let rack = $state<RackModule[]>([]);
  /** Whether any row has a picture yet — then the rows without one keep an
      empty well of the same size, so names line up. */
  const showPictures = $derived(catalogue.items.some((item) => item.pictures.length > 0));

  // The engine reference is stable for the panel's life, so these subscribe
  // once at mount rather than re-running on every state change.
  onMount(() =>
    engine.subscribeCatalogue((next) => {
      catalogue = next;
      // The final non-busy push is disk truth even when installFinished was
      // dropped while the WebView was hidden. Do not let stale queued or
      // downloading stream state keep overriding it indefinitely.
      if (!next.busy) run = settleInstallRun(run);
      // A fresh catalogue is the only sign a refresh finished — the request
      // carries no reply of its own.
      noteCatalogueArrived();
    }),
  );
  onMount(() =>
    engine.subscribeInstallProgress((event) => {
      run = reduceInstallProgress(run, event);
    }),
  );
  onMount(() =>
    engine.subscribeInstallFinished((result) => {
      // Rows render from disk state from here on; failures stay so their Retry
      // is still reachable.
      run = settleInstallRun(run);

      // The other half of an install, without being asked for: what was just
      // fetched is shown where it can be used. Only the row that was clicked,
      // and only if some of it actually landed.
      const pending = revealWhenInstalled;
      revealWhenInstalled = null;
      if (pending && pending.ids.some((id) => result.installed.includes(id))) {
        showInDrawer(pending.unitId);
      }
    }),
  );
  onMount(() => engine.subscribePatches((next) => (patches = next)));
  onMount(() => engine.subscribePlugins((next) => (plugins = next)));
  onMount(() => engine.subscribeRack((next) => (rack = next)));

  // Opening the panel re-resolves the catalogue: someone who has just come
  // online should not have to restart to see the current list.
  onMount(() => engine.refreshCatalogue());

  /** One row per package, its patch pack folded in, and the headings they sit
      under — see packageSections.ts. */
  const units = $derived(foldPackages(catalogue.items));
  const sections = $derived(packageSections(units));
  const updateUnits = $derived(units.filter((unit) => unitStatus(unit, run).kind === 'update'));
  const linkGroups = $derived(groupByCategory(catalogue.links));

  const stale = $derived(catalogue.source === 'cache' || catalogue.source === 'none');
  const installedCount = $derived(catalogue.items.filter((item) => item.installed).length);

  // ── The accordion ───────────────────────────────────────────────────────
  // One heading open at a time, as in Settings. Ids are prefixed by kind so a
  // catalogue heading can never collide with the panel's own sections.
  let openSection = $state<string | null>(lastOpenSection);
  function setOpenSection(next: string | null): void {
    openSection = next;
    lastOpenSection = next;
    confirmingRemoveId = null;
    confirmingRemoveAll = false;
  }
  const toggle = (id: string) => setOpenSection(openSection === id ? null : id);
  const categoryKey = (section: PackageSection) => `category:${section.id}`;

  // ── Reveal: "show me the package this patch came from" ──────────────────
  // Asked by a pack patch's Pack badge in the drawer; the mirror of showInDrawer.
  let listEl = $state<HTMLDivElement>();
  let revealedId = $state<string | null>(null);
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  /** Two 0.6s pulses (--animate-reveal-pulse), plus a breath so the last one
      finishes rather than being cut off mid-fade. */
  const REVEAL_MS = 1400;

  onMount(() => {
    const stop = onPanelRevealRequest(async (packageId) => {
      // The row is the unit's, so an add-on's id finds its plugin's row, and
      // the section holding it opens so the row is on screen at all.
      const unit = unitFor(units, packageId);
      if (unit === undefined) return;
      const section = sections.find((entry) => entry.units.includes(unit));
      if (section) setOpenSection(categoryKey(section));
      revealedId = unit.lead.id;

      await tick();
      const el = listEl?.querySelector(`[data-reveal-id="${CSS.escape(unit.lead.id)}"]`);
      el?.scrollIntoView({
        block: 'center',
        behavior: prefersReducedMotion.current ? 'instant' : 'smooth',
      });

      clearTimeout(revealTimer);
      revealTimer = setTimeout(() => (revealedId = null), REVEAL_MS);
    });
    return () => {
      stop();
      clearTimeout(revealTimer);
    };
  });

  // ── Actions ─────────────────────────────────────────────────────────────
  function formatBytes(bytes: number): string {
    if (bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.max(1, Math.round(mb))} MB`;
  }

  /** The row to show in the drawer when this run lands, or null. One row
      only: a bundle installs a folder's worth at once and there is no "that
      one" to scroll to. Cleared as it is spent. */
  let revealWhenInstalled: { unitId: string; ids: string[] } | null = null;

  function install(ids: string[], options: { unitId?: string; bundleId?: string } = {}): void {
    if (ids.length === 0) return;
    revealWhenInstalled = options.unitId ? { unitId: options.unitId, ids } : null;
    // Mark the rows immediately, dependencies included: the installer works
    // through them in order, and a row waiting its turn under "Install" reads
    // as a click that did nothing.
    run = queueInstallRows(run, resolveInstallIds(ids, catalogue.items));
    engine.installPackages(ids, options.bundleId);
  }

  /** How many modules in the live chain host a plugin this row installed.
      Matched through `PluginInfo.packageId`, so only plugins Plectrify put
      there count, never a same-named copy the user installed themselves. */
  function modulesUsing(unit: PackageUnit): number {
    const ids = new Set(unitMembers(unit).map((item) => item.id));
    const names = new Set(
      plugins.filter((p) => p.packageId !== undefined && ids.has(p.packageId)).map((p) => p.name),
    );
    return names.size === 0 ? 0 : rack.filter((m) => names.has(m.name)).length;
  }

  /** The row whose removal is waiting on an answer. Only ever asked when its
      plugin is in the rack: everything else removes on the click, because the
      row goes straight back to offering Install. */
  let confirmingRemoveId = $state<string | null>(null);

  function remove(unit: PackageUnit): void {
    if (confirmingRemoveId !== unit.lead.id && modulesUsing(unit) > 0) {
      confirmingRemoveId = unit.lead.id;
      return;
    }
    confirmingRemoveId = null;
    engine.uninstallPackages(unitInstalledIds(unit));
  }

  /** Everything a row would offer a button for on this platform. */
  const installAllIds = $derived(pendingInstallIds(catalogue, run));
  const installAllBytes = $derived(pendingDownloadBytes(catalogue, run));
  /** What the last Install all covers, dependencies included, so the button's
      own place can say how it is going: the rows it marks may all be in
      closed sections. */
  let installAllRun = $state<string[]>([]);
  const installAllProgress = $derived(runProgress(installAllRun, run));
  function installAll(): void {
    installAllRun = resolveInstallIds(installAllIds, catalogue.items);
    install(installAllIds);
  }

  let confirmingRemoveAll = $state(false);
  function removeAll(): void {
    confirmingRemoveAll = false;
    engine.uninstallPackages(
      catalogue.items.filter((item) => item.installed).map((item) => item.id),
    );
  }

  /** What one package put in the module drawer: its plugin, or the patches a
      pack installed. Empty for content a plugin opens rather than the drawer
      lists. */
  function drawerItemsOf(id: string): string[] {
    const { patchIds, pluginIds } = packageDrawerItems(id, patches, plugins);
    return [...patchIds, ...pluginIds];
  }

  /** The installed member of a row that has something in the drawer — the
      plugin, or failing that its patches — or undefined when there is nothing
      to show and the row's name should not be a link. */
  function drawerTarget(unit: PackageUnit): string | undefined {
    return unitMembers(unit).find((item) => item.installed && drawerItemsOf(item.id).length > 0)
      ?.id;
  }

  /** The other half of an install: where the thing just fetched turns up. The
      drawer only exists in edit mode, so this turns it on. */
  function showInDrawer(unitId: string): void {
    const unit = unitFor(units, unitId);
    engine.setAppSettings({ editMode: true });
    revealPackageInDrawer((unit && drawerTarget(unit)) ?? unitId);
  }

  // ── Progress ────────────────────────────────────────────────────────────
  function progressPercent(id: string): number {
    const row = run[id];
    if (!row || row.total <= 0) return 0;
    return Math.min(100, Math.round((row.received / row.total) * 100));
  }

  /** A queued row has done nothing yet, so it sits empty; once the bytes are
      in, the later stages keep it full rather than reading as progress lost. */
  function barPercent(id: string, stage: InstallStage): number {
    if (stage === 'queued') return 0;
    return stage === 'downloading' ? progressPercent(id) : 100;
  }

  function stageLabel(id: string, stage: InstallStage): string {
    if (stage === 'queued') return 'Waiting';
    if (stage === 'downloading') return `${progressPercent(id)}%`;
    return `${stage.charAt(0).toUpperCase()}${stage.slice(1)}`;
  }

  function installSize(unit: PackageUnit, ids: string[]): string {
    return formatBytes(
      unitMembers(unit)
        .filter((item) => ids.includes(item.id))
        .reduce((sum, item) => sum + item.downloadBytes, 0),
    );
  }

  // ── Bundles ─────────────────────────────────────────────────────────────
  /** The bundle button's one line: the verb, then what it costs. The verb
      follows what is on disk, not the install marker, which nothing clears
      when members are removed one by one afterwards. */
  function bundleLabel(bundle: CatalogueBundle): string {
    const pending = bundlePendingIds(bundle, catalogue, run);
    const size = formatBytes(bundlePendingBytes(bundle, catalogue, run));
    const nothingInstalled = bundle.missingPackageIds.length === bundle.packageIds.length;
    const verb =
      bundle.installedVersion === '' || nothingInstalled
        ? 'Install bundle'
        : bundle.updateAvailable
          ? 'Update bundle'
          : `Install ${pending.length} missing`;
    return size ? `${verb} · ~${size}` : verb;
  }

  type BundleRowState = 'installed' | 'missing' | 'outdated' | 'busy' | 'unavailable';

  /** A bundle's rows — its packages folded as the list folds them, so a
      plugin and its patches are one name here too — and where each stands. */
  function bundleRows(bundle: CatalogueBundle): { unit: PackageUnit; state: BundleRowState }[] {
    const seen = new Set<PackageUnit>();
    return bundle.packageIds.flatMap((id) => {
      const unit = unitFor(units, id);
      if (unit === undefined || seen.has(unit)) return [];
      seen.add(unit);
      const kind = unitStatus(unit, run).kind;
      const state: BundleRowState =
        kind === 'busy'
          ? 'busy'
          : kind === 'update'
            ? 'outdated'
            : kind === 'installed'
              ? 'installed'
              : kind === 'unavailable'
                ? 'unavailable'
                : 'missing';
      return [{ unit, state }];
    });
  }

  // ── Section headings ────────────────────────────────────────────────────
  const SECTION_ICONS: Record<SectionIcon, typeof PackageIcon> = {
    drive: FireIcon,
    modulation: WavesIcon,
    delay: RepeatIcon,
    reverb: CloudIcon,
    filter: FunnelIcon,
    amp: SpeakerHifiIcon,
    cab: WaveformIcon,
    other: PackageIcon,
  };

  // Order matters: what these are, how they reach you, the hosted exception,
  // then the two things people actually ask about (models, uninstall).
  const noticeParagraphs = $derived(
    [
      catalogue.notices.summary,
      catalogue.notices.fetched,
      catalogue.notices.hosted,
      catalogue.notices.models,
      catalogue.notices.uninstall,
    ].filter((text) => text.length > 0),
  );

  function updateAll(): void {
    install(
      updateUnits.flatMap((unit) => {
        const status = unitStatus(unit, run);
        return status.kind === 'update' ? status.ids : [];
      }),
    );
  }
</script>

<!-- One row: what it looks like, what it is called, the one thing it offers,
     and what it is for. A grid rather than a row of boxes, so the description
     runs under the action as well and wraps to three lines rather than six:
     picture | name … action
             | description ……… -->
{#snippet unitRow(unit: PackageUnit, detail: string)}
  {@const status = unitStatus(unit, run)}
  {@const unavailable = status.kind === 'unavailable'}
  {@const revealable = drawerTarget(unit) !== undefined}
  {@const removable = status.kind !== 'busy' && unitInstalledIds(unit).length > 0}
  {@const inUse = confirmingRemoveId === unit.lead.id ? modulesUsing(unit) : 0}
  {@const picture = unit.lead.pictures[0]}
  <!-- The inset pulse, because a row fills its Card edge to edge and the Card
       clips: an outward ring would lose its sides. -->
  <div
    data-reveal-id={unit.lead.id}
    class={['group/row flex flex-col', revealedId === unit.lead.id && 'animate-reveal-pulse-inset']}
  >
    <div
      class={[
        'relative grid items-start gap-x-[.6rem] rounded-md px-[.6rem] py-[.45rem]',
        showPictures ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]',
        revealable && 'hover:bg-control-hover',
      ]}
    >
      <!-- What the plugin looks like, so a row is recognisable before it is
           installed. Rows keep one well while any row has a picture, so names
           line up down a section while the catalogue is only partly captured. -->
      {#if picture}
        <!-- Hovering shows it at the size it was captured. -->
        <div
          class="relative z-10 row-span-2 flex-none"
          {@attach tooltip(unit.lead.name, {
            image: picture.image,
            imageSize: { width: picture.width, height: picture.height },
            placement: 'left',
          })}
        >
          <img
            src={picture.image}
            alt=""
            width={picture.width}
            height={picture.height}
            loading="lazy"
            decoding="async"
            draggable="false"
            class={[
              'block h-[3rem] w-[4.5rem] rounded-md border border-control-edge-soft bg-control-on object-cover object-top',
              unavailable && 'opacity-45',
            ]}
          />
        </div>
      {:else if showPictures}
        <div
          class="row-span-2 h-[3rem] w-[4.5rem] rounded-md border border-control-edge-soft bg-control-on"
          aria-hidden="true"
        ></div>
      {/if}

      <!-- The name, and with it the whole row when an installed package leads
           to the drawer: the button's ::after covers the row, under the
           picture and the actions, which sit above it. -->
      <div class="flex min-h-[1.6rem] min-w-0 items-center gap-[.4rem]">
        {#if revealable}
          <button
            type="button"
            class="peer/id min-w-0 cursor-pointer truncate text-left text-[.8rem] font-medium text-ink transition-colors group-hover/row:text-accent after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:[outline:var(--focus-ring)] focus-visible:after:outline-offset-(--focus-out)"
            onclick={() => showInDrawer(unit.lead.id)}
            aria-label="{unit.lead.name} — show in the module drawer"
          >
            {unit.lead.name}
          </button>
        {:else}
          <span
            class={[
              'min-w-0 truncate text-[.8rem] font-medium',
              unavailable ? 'text-ink/45' : 'text-ink',
            ]}
          >
            {unit.lead.name}
          </span>
        {/if}
        {#if unit.extras.length > 0}
          <span
            class="flex-none rounded-full border border-control-edge-soft px-[.35rem] text-[.6rem] leading-[1.4] font-semibold tracking-[.04em] text-muted"
          >
            + patches
          </span>
        {/if}
      </div>

      <div class="relative z-10 flex min-h-[1.6rem] items-center justify-end gap-1">
        {#if status.kind === 'busy'}
          <IconButton
            label="Cancel the install"
            tip="Cancel"
            tipPlacement="left"
            tone="warn"
            onclick={() => engine.cancelInstall()}
          >
            <XIcon size={13} />
          </IconButton>
        {:else if status.kind === 'failed'}
          {#if status.item.available}
            <Button
              size="sm"
              disabled={catalogue.busy}
              onclick={() => install(unitRetryIds(unit), { unitId: unit.lead.id })}
            >
              Retry
            </Button>
          {/if}
        {:else if status.kind === 'update'}
          <Button
            size="sm"
            tone="accent"
            disabled={catalogue.busy}
            tip="Update to {unit.lead.version}"
            tipPlacement="left"
            onclick={() => install(status.ids, { unitId: unit.lead.id })}
          >
            Update
          </Button>
        {:else if status.kind === 'install'}
          <Button
            size="sm"
            tone="accent"
            disabled={catalogue.busy}
            tip={installSize(unit, status.ids)}
            tipPlacement="left"
            onclick={() => install(status.ids, { unitId: unit.lead.id })}
          >
            Install
          </Button>
        {:else if status.kind === 'unavailable'}
          <span class="text-[.65rem] whitespace-nowrap text-muted/70"
            >Not available for this OS</span
          >
        {/if}

        {#if status.kind === 'installed'}
          <!-- "Installed" and Remove share one cell, so the row never changes
               width when the pointer arrives: the label goes invisible and the
               button appears in its place. -->
          <div class="grid items-center justify-items-end">
            <span
              class="col-start-1 row-start-1 flex items-center gap-1 text-[.68rem] whitespace-nowrap text-muted group-focus-within/row:invisible group-hover/row:invisible"
            >
              <CheckIcon size={12} weight="bold" class="text-accent" aria-hidden="true" />
              Installed
            </span>
            {#if removable}
              <IconButton
                label="Remove {unit.lead.name}"
                tip="Remove"
                tipPlacement="left"
                tone="warn"
                class="col-start-1 row-start-1 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100"
                onclick={() => remove(unit)}
              >
                <TrashIcon size={13} />
              </IconButton>
            {/if}
          </div>
        {:else if removable}
          <!-- Hidden until the row is pointed at or focused, but always in the
               tab order, so the keyboard reaches it as the mouse does. -->
          <IconButton
            label="Remove {unit.lead.name}"
            tip="Remove"
            tipPlacement="left"
            tone="warn"
            class="opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100"
            onclick={() => remove(unit)}
          >
            <TrashIcon size={13} />
          </IconButton>
        {/if}
      </div>

      <!-- Wrapped, never truncated: the sentence is the only thing telling four
           reverbs apart. Under the action too, so it has the row's width. -->
      <div
        class={[
          'col-span-2 text-[.7rem] leading-[1.35]',
          unavailable ? 'text-muted/60' : 'text-muted',
        ]}
      >
        {detail}
      </div>
    </div>

    {#if status.kind === 'busy'}
      <div class="flex items-center gap-2 px-[.6rem] pb-[.4rem]">
        <div class="h-0.75 min-w-0 flex-1 overflow-hidden rounded-full bg-control-on">
          <div
            class="h-full bg-accent transition-[width] duration-200"
            style:width="{barPercent(status.item.id, status.stage)}%"
          ></div>
        </div>
        <span class="shrink-0 font-mono text-[.625rem] text-muted tabular-nums">
          {stageLabel(status.item.id, status.stage)}
        </span>
      </div>
    {:else if status.kind === 'failed'}
      <p class="m-0 px-[.6rem] pb-[.4rem] text-[.7rem] leading-[1.35] text-warn">
        {describeInstallError(run[status.item.id]?.error)}
      </p>
    {/if}

    {#if confirmingRemoveId === unit.lead.id}
      <!-- The one case worth a second click: the plugin keeps playing, so what
           is really being decided is the state of every rig that names it. -->
      <InlineConfirmRow
        stacked
        dense
        message={`${inUse} ${inUse === 1 ? 'module in your rack uses' : 'modules in your rack use'} ${unit.lead.name}. It keeps playing until you load a rig again, then shows as a missing module.`}
        confirmLabel="Remove"
        onConfirm={() => remove(unit)}
        onCancel={() => (confirmingRemoveId = null)}
      />
    {/if}
  </div>
{/snippet}

{#snippet linkRow(link: CatalogueLink)}
  <RowButton layout="stack" class="rounded-none" onclick={() => engine.openExternalUrl(link.url)}>
    <span class="flex w-full min-w-0 items-center gap-2">
      <ArrowSquareOutIcon size={13} class="flex-none opacity-55" aria-hidden="true" />
      <span class="min-w-0 flex-1 truncate text-[.8rem] font-medium text-ink">{link.label}</span>
    </span>
    {#if link.note}
      <span class="w-full pl-[1.3rem] text-[.7rem] leading-[1.35] text-muted">{link.note}</span>
    {/if}
  </RowButton>
{/snippet}

{#snippet subheading(title: string)}
  <div class="mt-[.15rem] border-t border-ink/10 px-[.6rem] pt-[.35rem] pb-[.05rem]">
    <span class="text-[.6rem] font-semibold tracking-[.12em] text-muted/65 uppercase">{title}</span>
  </div>
{/snippet}

<!-- Updates, and the answer to the title bar's Refresh: "Checking…",
     then "Up to date" or what is waiting. Announced, because the answer
     may be nothing changing at all. -->
{#snippet updatesSummary()}
  <span class={['truncate', updateUnits.length > 0 && 'text-accent']} role="status">
    {#if refreshPhase() === 'checking'}
      Checking…
    {:else if updateUnits.length > 0}
      {updateUnits.length} available
    {:else if stale}
      Couldn't check
    {:else}
      Up to date
    {/if}
  </span>
{/snippet}

{#snippet hint(text: string)}
  <p class="m-0 px-[.6rem] py-[.3rem] text-[.7rem] leading-[1.45] text-muted">{text}</p>
{/snippet}

<!-- The Settings panel's language: a few cards of headings, each stating where
     it stands, opening in place one at a time. Closed, the panel is a short
     list of answers ("Installed", "1 available", "2 of 4") that fits without
     scrolling, and the one section someone came for opens where it stands.

     The bundle and Updates come first, because they answer the most at once;
     the catalogue's own sections follow; the websites and the licences, read
     once, close the list. -->
<div bind:this={listEl} class="flex flex-col gap-[.5rem] px-[.6rem] pt-2 pb-[.6rem]">
  {#if stale}
    <!-- A stale catalogue must never read as the current one. -->
    <p class="m-0 px-[.15rem] text-[.7rem] leading-[1.35] text-warn">
      {catalogue.error || "Showing a saved list — couldn't reach the server."}
    </p>
  {/if}

  {#if catalogue.items.length > 0}
    <Card>
      {#each catalogue.bundles as bundle (bundle.id)}
        {@const pending = bundlePendingIds(bundle, catalogue, run)}
        {@const rows = bundleRows(bundle)}
        {@const missing = rows.filter((row) => row.state === 'missing').length}
        {#snippet bundleSummary()}
          {#if rows.some((row) => row.state === 'busy')}
            <span class="truncate">Installing…</span>
          {:else if pending.length === 0}
            <span
              class="size-[.4rem] flex-none rounded-full bg-accent shadow-[0_0_6px_var(--color-accent)]"
              aria-hidden="true"
            ></span>
            <span class="truncate">Installed</span>
          {:else if missing === 0}
            <span class="truncate text-accent">Update</span>
          {:else}
            <span class="truncate text-accent">
              {missing === rows.length ? 'Not installed' : `${missing} missing`}
            </span>
          {/if}
        {/snippet}
        <AccordionSection
          label={bundle.name}
          icon={GiftIcon}
          summary={bundleSummary}
          open={openSection === `bundle:${bundle.id}`}
          onToggle={() => toggle(`bundle:${bundle.id}`)}
        >
          {#if bundle.description}
            {@render hint(bundle.description)}
          {/if}
          <!-- What is in it, by name: a tick for what you have, a dashed
               outline for what the button below would fetch. -->
          <ul class="m-0 flex list-none flex-wrap gap-1 px-[.6rem] pt-[.15rem] pb-[.45rem]">
            {#each rows as row (row.unit.lead.id)}
              <li
                class={[
                  'flex items-center gap-[.2rem] rounded-control-xs px-[.4rem] py-[.1rem] text-[.65rem]',
                  row.state === 'installed' || row.state === 'busy'
                    ? 'bg-control-on text-control-body'
                    : row.state === 'outdated'
                      ? 'bg-control-on text-accent'
                      : 'border border-dashed border-control-edge text-muted',
                ]}
                title={row.state === 'unavailable'
                  ? 'Not available for this OS'
                  : row.state === 'outdated'
                    ? 'Update available'
                    : undefined}
              >
                {#if row.state === 'installed'}
                  <CheckIcon size={10} weight="bold" class="text-accent" aria-hidden="true" />
                {/if}
                {row.unit.lead.name}
              </li>
            {/each}
          </ul>
          {#if pending.length > 0}
            <div class="px-[.6rem] pb-[.3rem]">
              <Button
                tone="accent"
                block
                disabled={catalogue.busy}
                onclick={() => install(pending, { bundleId: bundle.id })}
              >
                {bundleLabel(bundle)}
              </Button>
            </div>
          {/if}
        </AccordionSection>
      {/each}

      <AccordionSection
        label="Updates"
        icon={ArrowCircleUpIcon}
        summary={updatesSummary}
        warn={stale && updateUnits.length === 0 && refreshPhase() !== 'checking'}
        open={openSection === 'updates'}
        onToggle={() => toggle('updates')}
      >
        {#each updateUnits as unit (unit.lead.id)}
          {@render unitRow(unit, `${unit.lead.installedVersion} → ${unit.lead.version}`)}
        {:else}
          {@render hint(
            stale
              ? "Couldn't reach the server to check. Try Refresh in the title bar."
              : 'Everything installed is up to date.',
          )}
        {/each}
        {#if updateUnits.length > 1}
          <div class="flex justify-end px-[.6rem] py-[.2rem]">
            <Button size="sm" tone="accent" disabled={catalogue.busy} onclick={updateAll}>
              Update all
            </Button>
          </div>
        {/if}
      </AccordionSection>
    </Card>

    <!-- One heading per catalogue section. The panel names none of them and
         decides none of the order: what is worth offering changes with the
         catalogue, and a heading compiled in could only describe the mix that
         existed the day it shipped. -->
    <Card>
      {#each sections as section (section.id)}
        {@const summary = sectionSummary(section, run)}
        {#snippet categorySummary()}
          {#if summary.kind === 'busy'}
            {#if summary.percent !== null}
              <span
                class="h-0.75 w-[3.2rem] flex-none overflow-hidden rounded-full bg-control-on"
                aria-hidden="true"
              >
                <span class="block h-full bg-accent" style:width="{summary.percent}%"></span>
              </span>
            {/if}
            <span class="truncate">Installing</span>
          {:else if summary.kind === 'update'}
            <span class="truncate text-accent">Update</span>
          {:else if summary.installed === 0}
            <span class="truncate">{summary.total} to try</span>
          {:else}
            <span class="truncate">{summary.installed} of {summary.total}</span>
          {/if}
        {/snippet}
        <AccordionSection
          label={section.label}
          icon={SECTION_ICONS[sectionIcon(section.label)]}
          summary={categorySummary}
          open={openSection === categoryKey(section)}
          onToggle={() => toggle(categoryKey(section))}
        >
          {#each section.units as unit (unit.lead.id)}
            {@render unitRow(
              unit,
              unit.lead.unlisted
                ? `${unit.lead.purpose} · No longer offered, still installed.`
                : unit.lead.purpose,
            )}
          {/each}
        </AccordionSection>
      {/each}
    </Card>
  {:else}
    <!-- An empty catalogue is a failure, and the title bar still carries
         Refresh, the one control that can do anything about it. -->
    <Card>
      <p class="m-0 px-[.6rem] py-[.45rem] text-[.7rem] leading-[1.35] text-warn">
        {catalogue.error || 'No plugin catalogue available.'}
      </p>
    </Card>
  {/if}

  <Card>
    {#if catalogue.links.length > 0}
      <!-- Where to get what Plectrify does not host. Opening the browser is
           said once, at the top, rather than implied on every row. -->
      <AccordionSection
        label="More free plugins"
        icon={GlobeIcon}
        summary="{catalogue.links.length} websites"
        open={openSection === 'links'}
        onToggle={() => toggle('links')}
      >
        {@render hint(
          "Plectrify can't install these. Each opens the maker's page in your browser.",
        )}
        {#each linkGroups as group (group.path.join('/'))}
          {#if linkGroups.length > 1}
            {@render subheading(group.category)}
          {/if}
          {#each [...group.entries, ...group.children.flatMap((child) => child.entries)] as link (link.url)}
            {@render linkRow(link)}
          {/each}
        {/each}
      </AccordionSection>
    {/if}

    <!-- Reference material, read once: the catalogue's licence notices, each
         package's licence and project page (where a re-hosted package's source
         is published), where things install, and the clean-slate Remove all. -->
    <AccordionSection
      label="Licences & removal"
      icon={ScalesIcon}
      summary="{installedCount} installed"
      open={openSection === 'about'}
      onToggle={() => toggle('about')}
    >
      {#each noticeParagraphs as paragraph (paragraph)}
        {@render hint(paragraph)}
      {/each}

      {#if catalogue.items.length > 0}
        {@render subheading('Licences')}
        <ul class="m-0 list-none p-0 pb-[.2rem]">
          {#each catalogue.items as item (item.id)}
            <li class="flex items-center gap-2 py-[.1rem] pr-[.35rem] pl-[.6rem] text-[.7rem]">
              <span class="min-w-0 flex-1 truncate text-control-body">{item.name}</span>
              {#if item.licenseUrl}
                <Button
                  variant="link"
                  class="flex-none"
                  onclick={() => engine.openExternalUrl(item.licenseUrl)}
                >
                  {item.licenseId}
                </Button>
              {:else}
                <span class="flex-none text-muted">{item.licenseId}</span>
              {/if}
              {#if item.projectUrl}
                <IconButton
                  size="xs"
                  label="{item.name} project page"
                  tip="Project page"
                  tipPlacement="left"
                  onclick={() => engine.openExternalUrl(item.projectUrl)}
                >
                  <ArrowSquareOutIcon size={13} />
                </IconButton>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}

      {#if catalogue.dir}
        <p
          class="m-0 truncate px-[.6rem] py-[.3rem] text-[.68rem] text-muted/70"
          title={catalogue.dir}
        >
          Installs to {catalogue.dir}
        </p>
      {/if}

      {#if installAllProgress.active}
        <!-- Install all's progress, where it was clicked: the rows it is
             working through may all be in closed sections. -->
        {@const p = installAllProgress}
        {@const current = catalogue.items.find((item) => item.id === p.current)}
        <div class="flex flex-col gap-[.3rem] px-[.6rem] pt-[.2rem]" role="status">
          <div class="flex items-center gap-2">
            <span class="min-w-0 flex-1 truncate text-[.7rem] text-muted">
              Installing {Math.min(p.done + 1, p.total)} of {p.total}{current
                ? ` · ${current.name}`
                : ''}
            </span>
            <IconButton
              label="Cancel the install"
              tip="Cancel"
              tipPlacement="left"
              tone="warn"
              onclick={() => engine.cancelInstall()}
            >
              <XIcon size={13} />
            </IconButton>
          </div>
          <div class="h-0.75 overflow-hidden rounded-full bg-control-on">
            <div
              class="h-full bg-accent transition-[width] duration-200"
              style:width="{Math.round(p.fraction * 100)}%"
            ></div>
          </div>
        </div>
      {:else if installAllIds.length > 0 || installedCount > 0}
        {#if installAllProgress.failed > 0}
          <p class="m-0 px-[.6rem] pt-[.2rem] text-[.7rem] leading-[1.35] text-warn">
            {installAllProgress.failed} of {installAllProgress.total} could not be installed — their rows
            say why.
          </p>
        {/if}
        <div class="flex flex-wrap items-center gap-1 px-[.6rem] pt-[.2rem]">
          {#if confirmingRemoveAll}
            <InlineConfirmRow
              message={`Remove all ${installedCount} packages?`}
              confirmLabel="Remove all"
              dense
              onConfirm={removeAll}
              onCancel={() => (confirmingRemoveAll = false)}
            />
          {:else}
            {#if installAllIds.length > 0}
              <!-- No confirmation: it only fetches what each row already
                   offers, and every row can be removed again. -->
              <Button
                variant="ghost"
                size="sm"
                tone="accent"
                disabled={catalogue.busy}
                tip={installAllBytes > 0 ? `~${formatBytes(installAllBytes)}` : undefined}
                tipPlacement="top"
                onclick={installAll}
              >
                <DownloadSimpleIcon size={13} aria-hidden="true" />
                Install all
              </Button>
            {/if}
            {#if installedCount > 0}
              <Button
                variant="ghost"
                size="sm"
                tone="warn"
                disabled={catalogue.busy}
                onclick={() => (confirmingRemoveAll = true)}
              >
                <TrashIcon size={13} aria-hidden="true" />
                Remove all
              </Button>
            {/if}
          {/if}
        </div>
      {/if}
    </AccordionSection>
  </Card>
</div>
