<script lang="ts">
  import { DESCRIPTION, IDENTITY, PRODUCT, TAGLINE } from '$lib/site';
  import DownloadButtons from '$lib/components/DownloadButtons.svelte';
  import Knob from '$lib/components/Knob.svelte';
  import tone3000Logo from '$lib/assets/tone3000-logo.svg';
  import screenshotRack from '$lib/assets/screenshot-rack.png';

  /* The status bar's readouts, in a strip under the hero: four facts a
     guitarist checks before reading on, set the way the app sets its own
     numbers. The first is what the engine itself adds to the round trip:
     nothing, since the gate, the level stages and the limiter have no
     lookahead and the graph adds no buffer of its own. Deliberately not a
     latency figure: a buffer's length (64 samples is 1.3 ms at 48 kHz) is the
     same in every host, and the round trip belongs to the interface and the
     plugins in the chain, so neither is ours to promise. */
  const readouts = [
    { value: '+0', unit: 'ms', label: 'Added by the engine' },
    { value: 'VST3', unit: '', label: 'And older plugins' },
    { value: '1000s', unit: '', label: 'Amp captures on TONE3000' },
    { value: 'Free', unit: '', label: 'Every release, no paid tier' },
  ];

  /* Each feature is drawn as a module card from the app: a title band in the
     module's colour, a face, and a ruled mono footer. The colours are the
     app's own look-picker palette (ui/src/features/module/LookPicker.svelte),
     so a card here is a card a user could have made there. Each card sets
     --color-accent to its colour, so the vignette inside (knob arcs, the lifted
     chip, the selected rig) wears the module's colour rather than the site's
     mint. Everything said must be literally true of the shipping app. */
  type Art = 'latency' | 'chain' | 'split' | 'knobs' | 'rigs';
  const features: { title: string; body: string; foot: string; color: string; art: Art }[] = [
    {
      title: 'Low latency',
      body: 'ASIO on Windows, CoreAudio on macOS, JACK or PipeWire on Linux. Plug in and play in real time.',
      foot: 'ASIO · CoreAudio · JACK',
      color: '#22c55e',
      art: 'latency',
    },
    {
      title: 'Your plugins, any order',
      body: 'Runs your own plugin amps and effects, from any maker, in any chain you like.',
      foot: 'VST3 and older',
      color: '#f97316',
      art: 'chain',
    },
    {
      title: 'Two amps at once',
      body: 'Split the chain into parallel paths, each with its own volume, pan, mute and solo.',
      foot: 'Volume · pan · mute · solo',
      color: '#3b82f6',
      art: 'split',
    },
    {
      title: 'Only the controls you use',
      body: 'Map the few knobs you actually reach for, and hide the rest of the plugin.',
      foot: 'Knobs · patches',
      color: '#8b5cf6',
      art: 'knobs',
    },
    {
      title: 'Save and recall',
      body: 'Save rigs and patches, load them any time. Your last session restores on launch.',
      foot: 'Rigs · patches · autosave',
      color: '#ec4899',
      art: 'rigs',
    },
  ];

  /* The two occasions the app is opened for, each tagged with the app's own
     mode name. Every item listed ships in the sidebar today; see
     ui/src/features/. */
  const occasions: { tag: string; title: string; body: string; items: string[] }[] = [
    {
      tag: 'Practice',
      title: 'At home',
      body: 'Tune up, set a tempo and loop a passage until you have it, all without leaving your rig.',
      items: ['Tuner', 'Metronome with tap tempo', 'Looper'],
    },
    {
      tag: 'Perform',
      title: 'On stage',
      body:
        'Put your songs in a setlist, and each one loads its rig. Step through the set with a ' +
        'MIDI footswitch.',
      items: ['Songs and setlists', 'Scenes', 'MIDI learn'],
    },
  ];
</script>

<svelte:head>
  <title>{PRODUCT} · {TAGLINE}</title>
  <meta name="description" content={DESCRIPTION} />
  <meta property="og:title" content="{PRODUCT} · {TAGLINE}" />
  <meta property="og:description" content={DESCRIPTION} />
  <meta property="og:type" content="website" />
  <meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<!-- ── Hero ───────────────────────────────────────────────────────────────
     Copy on the left, the app on the right. On a wide screen the screenshot
     runs past the column and off the page edge, turned a few degrees towards
     the copy: the rack reads as a thing on a desk rather than a picture in a
     frame. The section clips it, so it never widens the page. -->
<section class="relative overflow-hidden px-5 pt-16 sm:px-8 sm:pt-24">
  <div class="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
    <div>
      <p class="eyebrow flex items-center gap-2">
        <span class="bg-accent size-1.5 rounded-full"></span>
        Guitar rig · Windows · macOS · Linux
      </p>
      <h1 class="mt-5 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
        Your pedalboard, <span class="text-accent">without the DAW.</span>
      </h1>
      <!-- The TONE3000 sentence lives here rather than in site.ts because it
           ends in their wordmark, which is markup. First appearance of the mark
           on the page, so it is the full logo, per their integration rules. -->
      <p class="text-muted mt-6 max-w-md text-lg leading-relaxed">
        {IDENTITY} Thousands of amp captures from
        <img
          src={tone3000Logo}
          alt="TONE3000"
          class="inline-block h-[0.95em] w-auto translate-y-[0.02em] select-none"
        />
      </p>
      <div class="mt-10">
        <DownloadButtons align="start" />
      </div>
    </div>

    <!-- The hero shot is the real app: the product's whole claim is that it
         looks like a pedalboard, and a picture of the thing makes that claim
         as no diagram can. The fill is the solid panel token and the hairline
         is drawn inward over the image by a clipped overlay, so nothing of the
         page shows through the corners. Eager and high priority, with its
         intrinsic size declared: this is the page's LCP. -->
    <div class="relative lg:-mr-40">
      <div
        class="rounded-control-lg bg-panel-solid relative overflow-hidden shadow-(--shadow-panel) lg:[transform:perspective(2000px)_rotateY(-8deg)]"
      >
        <img
          src={screenshotRack}
          alt="The Plectrify rack: a wah feeding two parallel amp lanes, then a multi-effect and a reverb, with the module drawer open on TONE3000 amp captures and cabinet IRs"
          width="2096"
          height="1395"
          fetchpriority="high"
          class="block h-auto w-full"
        />
        <div
          class="rounded-control-lg pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-ink)_14%,transparent)]"
          aria-hidden="true"
        ></div>
      </div>
    </div>
  </div>
</section>

<!-- ── Readouts ─────────────────────────────────────────────────────────── -->
<section class="px-5 pt-20 sm:px-8">
  <dl
    class="bg-chrome border-control-edge-hair rounded-control-lg mx-auto grid max-w-6xl grid-cols-2 border lg:grid-cols-4"
  >
    {#each readouts as r, i (r.label)}
      <div
        class={[
          'flex flex-col-reverse px-6 py-5',
          i % 2 === 1 && 'border-control-edge-hair border-l',
          i >= 2 && 'border-control-edge-hair border-t lg:border-t-0',
          i === 2 && 'lg:border-l',
        ]}
      >
        <dt class="text-control-quiet mt-1 font-mono text-[0.62rem] tracking-[0.12em] uppercase">
          {r.label}
        </dt>
        <dd class="text-accent font-mono text-2xl font-semibold tabular-nums">
          {r.value}{#if r.unit}<span class="ml-1 text-sm">{r.unit}</span>{/if}
        </dd>
      </div>
    {/each}
  </dl>
</section>

<!-- ── Features ─────────────────────────────────────────────────────────── -->
<section id="features" class="scroll-mt-24 px-5 pt-24 sm:px-8">
  <div class="mx-auto max-w-6xl">
    <p class="eyebrow">The rack</p>
    <h2 class="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
      Every feature is a module.
    </h2>

    <div class="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <!-- TONE3000 leads, on a dark band: their wordmark is drawn for a dark
           ground and is reproduced verbatim, never recoloured into a band. -->
      <article class="surface surface-hover flex flex-col overflow-hidden">
        <div class="bg-well border-control-edge-hair flex h-9 items-center border-b px-4">
          <img src={tone3000Logo} alt="TONE3000" class="h-3.5 w-auto select-none" />
        </div>
        <div class="flex flex-1 flex-col p-6">
          <h3 class="text-ink text-[1.05rem] font-semibold tracking-tight">
            Thousands of amp captures
          </h3>
          <p class="text-muted mt-2.5 text-[0.9rem] leading-relaxed">
            Load a capture of a real amp from the TONE3000 library, right inside the app. No plugins
            of your own needed.
          </p>
        </div>
        {@render foot('Amp captures · impulse responses')}
      </article>

      {#each features as feature (feature.title)}
        <article
          class="surface surface-hover flex flex-col overflow-hidden"
          style="--color-accent: {feature.color}"
        >
          <h3
            class="flex h-9 items-center justify-between px-4 font-mono text-[0.66rem] font-semibold tracking-[0.1em] text-[#08090b] uppercase"
            style="background: {feature.color}"
          >
            {feature.title}
            <span class="size-2 rounded-full bg-black/55" aria-hidden="true"></span>
          </h3>
          <div class="flex flex-1 flex-col p-6">
            <!-- One fixed-height vignette row on every card, so bodies align
                 across the grid. Decorative: each restates its card's title. -->
            <div class="flex h-14 items-center" aria-hidden="true">
              {#if feature.art === 'latency'}
                {@render latency()}
              {:else if feature.art === 'chain'}
                {@render chain()}
              {:else if feature.art === 'split'}
                {@render split()}
              {:else if feature.art === 'knobs'}
                {@render knobs()}
              {:else}
                {@render rigs()}
              {/if}
            </div>
            <p class="text-control-body mt-4 text-[0.9rem] leading-relaxed">{feature.body}</p>
          </div>
          {@render foot(feature.foot)}
        </article>
      {/each}
    </div>
  </div>
</section>

<!-- ── Feature vignettes ────────────────────────────────────────────────────
     Each is a still of one corner of the rack, in the app's own tokens. Static
     on purpose, like the Knob: the page is a picture of the product, not a copy
     of it. -->

{#snippet foot(text: string)}
  <p
    class="border-control-edge-hair text-control-off border-t px-6 py-2.5 font-mono text-[0.58rem] tracking-[0.12em] uppercase"
  >
    {text}
  </p>
{/snippet}

{#snippet latency()}
  <div class="flex items-baseline gap-3">
    <span class="text-accent font-mono text-2xl font-semibold tabular-nums">
      +0<span class="ml-1 text-sm">ms</span>
    </span>
    <span class="text-control-quiet font-mono text-[0.62rem] tracking-[0.08em] uppercase">
      Added by the engine
    </span>
  </div>
{/snippet}

<!-- Three modules in a chain, the middle one lifted mid-drag. -->
{#snippet chain()}
  <div class="flex items-center">
    {@render chip('Drive')}
    {@render wire()}
    <span
      class="rounded-control-xs border-accent text-accent -translate-y-1.5 rotate-[-3deg] border bg-[color-mix(in_srgb,var(--color-accent)_10%,transparent)] px-2.5 py-1 font-mono text-[0.62rem] font-semibold tracking-[0.08em] uppercase"
    >
      Amp
    </span>
    {@render wire()}
    {@render chip('Reverb')}
  </div>
{/snippet}

<!-- One input fanning into two lanes and summing again. -->
{#snippet split()}
  <div class="flex items-center">
    <svg
      width="34"
      height="56"
      viewBox="0 0 34 56"
      fill="none"
      stroke="var(--edge-hover)"
      stroke-width="1.25"
    >
      <path d="M0 28 H10 C18 28 18 12 26 12 H34" />
      <path d="M10 28 C18 28 18 44 26 44 H34" />
    </svg>
    <div class="flex flex-col gap-2">
      {@render chip('Amp A')}
      {@render chip('Amp B')}
    </div>
    <svg
      width="34"
      height="56"
      viewBox="0 0 34 56"
      fill="none"
      stroke="var(--edge-hover)"
      stroke-width="1.25"
    >
      <path d="M0 12 H8 C16 12 16 28 24 28 H34" />
      <path d="M0 44 H8 C16 44 16 28 24 28" />
    </svg>
  </div>
{/snippet}

<!-- Two mapped knobs: the whole module card, as far as the player is concerned. -->
{#snippet knobs()}
  <div class="flex items-end gap-4">
    <Knob label="Gain" value={0.68} size={40} />
    <Knob label="Tone" value={0.42} size={40} />
  </div>
{/snippet}

<!-- The rig list, one row selected. -->
{#snippet rigs()}
  <ul class="flex w-full max-w-[13rem] flex-col gap-1 font-mono text-[0.68rem] tracking-[0.04em]">
    <li
      class="rounded-control-xs text-ink flex items-center gap-2 bg-[color-mix(in_srgb,var(--color-accent)_14%,transparent)] px-2 py-1"
    >
      <span class="bg-accent size-1.5 rounded-full"></span>
      Clean Twin
    </li>
    <li class="text-control-quiet flex items-center gap-2 px-2 py-0.5">
      <span class="border-control-edge size-1.5 rounded-full border"></span>
      Doom Stack
    </li>
  </ul>
{/snippet}

{#snippet chip(label: string)}
  <span
    class="rounded-control-xs border-control-edge text-control-body border bg-[var(--fill-rest)] px-2.5 py-1 font-mono text-[0.62rem] font-semibold tracking-[0.08em] uppercase"
  >
    {label}
  </span>
{/snippet}

{#snippet wire()}
  <span class="bg-control-edge-hover h-px w-3"></span>
{/snippet}

<!-- ── Practice and stage ───────────────────────────────────────────────── -->
<section id="practice" class="scroll-mt-24 px-5 pt-24 sm:px-8">
  <div class="mx-auto max-w-6xl">
    <h2 class="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
      Practice and performance
    </h2>

    <div class="mt-8 grid gap-4 lg:grid-cols-2">
      {#each occasions as occasion (occasion.title)}
        <article class="surface surface-hover flex flex-col p-8">
          <span
            class="rounded-control-xs bg-accent text-accent-ink self-start px-2 py-0.5 font-mono text-[0.6rem] font-bold tracking-[0.12em] uppercase"
          >
            {occasion.tag}
          </span>
          <h3 class="text-ink mt-4 text-2xl font-semibold tracking-tight text-balance">
            {occasion.title}
          </h3>
          <p class="text-muted mt-2 leading-relaxed text-pretty">{occasion.body}</p>
          <ul class="mt-6 flex flex-wrap gap-2">
            {#each occasion.items as item (item)}
              <li
                class="rounded-control-sm border-control-edge bg-control-rest text-control-body border px-3 py-1.5 font-mono text-[0.66rem] tracking-[0.08em] uppercase"
              >
                {item}
              </li>
            {/each}
          </ul>
        </article>
      {/each}
    </div>
  </div>
</section>

<!-- ── Download ─────────────────────────────────────────────────────────────
     A panel with the title band the app's dialogs carry: the heading on a
     solid strip of the logo's mint, dark, with the pick before it. The
     buttons sit as a second column on desktop, so the panel reads heading →
     promise → action left to right. -->
<section id="download" class="scroll-mt-24 px-5 py-24 sm:px-8">
  <div class="mx-auto max-w-6xl">
    <div class="surface relative overflow-hidden">
      <h2
        class="title-band flex h-14 items-center gap-3 bg-[#00ffcc] px-6 text-xl font-bold text-[#08090b] sm:px-10"
      >
        Download
      </h2>
      <div class="grid gap-8 p-6 sm:p-10 lg:grid-cols-[1fr_auto] lg:items-center lg:gap-12">
        <div class="max-w-xl">
          <p class="text-muted leading-relaxed text-pretty">
            {PRODUCT} is free, now and for every future release. Bring your own plugins, or play amp captures
            from TONE3000.
          </p>
          <ul class="mt-6 flex flex-wrap gap-2">
            {#each ['No account', 'No telemetry', 'No paid tier'] as promise (promise)}
              <li
                class="rounded-control-xs border-control-edge-soft text-control-quiet border px-2.5 py-1 font-mono text-[0.62rem] tracking-[0.08em] uppercase"
              >
                {promise}
              </li>
            {/each}
          </ul>
        </div>

        <div>
          <DownloadButtons />
        </div>
      </div>

      <div class="border-control-edge-hair border-t px-6 py-4 sm:px-10">
        <p class="text-muted text-sm">
          New to it? The <a href="/docs/getting-started" class="text-accent hover:underline">
            getting-started guide
          </a> takes about five minutes.
        </p>
      </div>
    </div>
  </div>
</section>
