# AGENTS.md — `Source/plugins/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## Scanning out of process

**The standalone scans in a separate process** (`PluginScanWorker.h`,
issue #40). A scan instantiates every plugin file it finds, and a plugin
is arbitrary code: one that crashes takes the process down, and one that
leaves a thread, a timer or a window procedure behind after JUCE unloads
it takes the process down *later* — seconds after "Scan complete", which
is what 0.1.8 did on a machine full of VST2-era `.dll`s, with no dump and
no log line because a plugin had also replaced the crash handler on its
way through. So the scan thread no longer loads anything: for each file it
asks a **worker** — this same executable, relaunched with
`--plectrify-scan-worker:<pipe>` (JUCE's `ChildProcessCoordinator` /
`ChildProcessWorker`, the AudioPluginHost arrangement) — which loads the
file and sends back the `PluginDescription`s as XML. `Main.cpp` constructs
a `PluginScanWorker` instead of the main window when it sees that command
line, allows itself beside the running instance, and gives the worker its
own `plectrify-scan.log` (whose last "Scanning …" line names the file a
dead worker was loading) and *no* crash handler: its deaths are the point,
and a dump per crashing plugin per scan would fill `crashes/` with other
people's bugs. On Windows it suppresses the OS error boxes a missing
dependency or a crash would otherwise park behind the app. The worker is
killed when the scan ends, so anything a plugin left running dies with
it. `OutOfProcessPluginScanner` is the app's side, a
`KnownPluginList::CustomScanner`: a worker that dies **after** a request
was sent, or that does not answer within 90 s, means that file is
blacklisted (returning false there is what blacklists); a worker found
dead **before** the next request could be sent was killed by the previous
file's leftovers, so a fresh one is started and nobody is blamed. Two
fresh workers in a row dying before describing a single file means the
worker itself cannot run here, and the rest of that scan falls back to
in-process loading, logged. How a death is *noticed* is per platform: a
broken pipe reports it at once on Linux and macOS, but on Windows the app
owns the named pipe and JUCE's server end answers a broken pipe by
waiting for the next client, so only the ping timeout would say — 20 s
per crashing plugin, measured. The worker therefore sends its process id
as its first message and the app polls a handle to the process while it
waits (`OutOfProcessPluginScanner::Worker::processHasExited`), with a
short grace for a reply the worker wrote before it died — a plugin that
answered and then took the worker down with a leftover thread is not a
crash of that file. The dead-man's-pedal file is written only for
in-process scans — out of process, the app being killed mid-scan is no
evidence against the file the worker happened to hold — but a pedal an
older build left behind is still honoured at the start of every scan.
`PlectrifyScanWorkerProbe` (manual, not a CTest) drives this scanner
against real workers over a list of plugin files round after round and
compares the rounds; it is what found the reply hand-over crash a single
scan only hits when two consecutive descriptions are the same length.

**The VST3 build still scans in-process.** Inside a DAW the executable is
the DAW's, so there is no worker to launch; `HostServices::
pluginScanWorkerExecutable()` is the switch (the standalone answers with
its own exe, the plugin inherits the empty default) and
`PluginManager::setScanWorkerExecutable` is what it feeds. Shipping a
scanner binary inside the plugin bundle is the way to close that gap.

## Legacy plugins

What follows from hosting a second format: a plugin's identity is **name +
format** (`PluginFormat = 'vst3' | 'legacy'`, absent → `'vst3'`, on
`PluginInfo`, `RackModule` and `Patch.pluginFormat`), because vendors ship
both formats under one name and a VST3 state chunk loaded into a same-named
`.dll` is a broken module — `pluginIdentityKey` / `patchFitsModule` /
`patchFitsPlugin` in `patches.ts` are the only comparison, used by the card's
patch menu, the drawer tile, the drop target and `applyPatchTone`. Freeware
lives wherever its installer put it, so **Settings → Plugin folders** adds
folders to the search path: engine-owned (`PluginManager::addUserFolder`,
`plugin_folders.json`), the page names no path in either direction (Add opens
the OS folder picker on the engine's side, Remove hands back a pushed path),
the added folder is scanned at once through the existing scan queue, and the
list rides its own `pluginFoldersChanged` stream rather than `appInfo`, which
the diagnostics paste into public issues. **Each format walks only its own
places** (`PluginManager::pathsForFormat`): its default locations, every user
folder, and — VST3 alone — the managed and bundled directories. The legacy
format's search takes every loose `.dll` it meets, so walking the VST3 folders
too LoadLibrary'd vendor helper DLLs during the scan and reported the 32-bit
ones as skipped plugins. A folder the user adds is searched by both, since
naming the format is exactly what they did not do. Each format's file list is
built once per scan and shared by the scanner and the skipped-plugin pass. And
because JUCE's scanner is
silent about a binary it cannot load, `PluginBinary.h` reads the PE/ELF/
Mach-O header of every file the scan found and produced nothing for — every
per-architecture binary in a bundle, silent if any could be the host's — and the
"Skipped plugins" dialog shows a reason (`bits32`, `wrongArch` →
`describeSkipReason`) instead of a Retry button for those. **32-bit plugins
are out of scope** — no bridge; the dialog points Windows users at jBridge —
as are AU and CLAP hosting.
