# AGENTS.md — `Source/app/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## Linux

**Linux specifics.** It is the third target, not a replacement, and it uses
the native title bar like macOS. Its paths: data root `~/.config/Plectrify`,
managed plugins `~/.vst3` (shared with other vendors, so non-exclusive exactly
as on macOS), content root `/var/lib/Plectrify`, created mode 1777 by the
.deb's postinst — a dev machine needs `sudo install -d -m 1777
/var/lib/Plectrify` once, which the dev loop warns about. A first run opens at
most 32 input channels (`inputChannelsToOpen`): PipeWire's ALSA `default`
device advertises 128 and its converter crashes beyond 64. **JACK means
PipeWire's JACK**, and the app has to make that so itself
(`Source/app/PipeWireJack.h`): JUCE's JACK type dlopens `libjack.so.0` by
name, and distributions keep PipeWire's copy out of the loader's default path
on purpose (Ubuntu ships the enabling `ld.so.conf` fragment only as an example
under `/usr/share/doc/pipewire`), so the name lands on jackd2's client
library, which finds no `jackd`, lists no device, and the first-run choice
falls back to ALSA — which opens the interface exclusively and silences every
other application for as long as the app runs. So, before the device manager
creates its types, `MainComponent` loads PipeWire's library by full path when
PipeWire's socket exists; glibc then resolves JUCE's lookup by soname to the
copy already loaded. Only while PipeWire runs: a machine running a real
`jackd` keeps its own JACK. The paths and the rule are pure and pinned in
`Plectrify.AudioSetupRules`. Upstream Neural Amp
Modeler is iPlug2 with no Linux target, so `Source/namplugin/` is our own JUCE
VST3 around NeuralAmpModelerCore and AudioDSPTools (pinned in
`CMakeLists.txt`), built in-tree as `PlectrifyNam` rather than fetched through
`bundled-plugins.json`. It is deliberately named `NeuralAmpModeler` and keeps
upstream's parameter order and iPlug2 state layout, so `NamStateCodec`, the
TONE3000 knob template and every patch work unchanged — keep both in step with
upstream. The core is C++20 and compiled as an OBJECT library, because its
architecture registry lives in static initialisers a static archive drops.
The release is a .deb (`scripts/release.linux.ts`, which explains why not an
AppImage), asset slug `linux-x64`. **Updates come through APT, not by
re-downloading**: Ubuntu's App Center opens a newer local .deb and shows
"Installed" with no upgrade, so the package installs a deb822 source plus the
public key, pointing at a signed flat repository the Linux release job uploads
beside the .deb (`Packages`, `Release`, `InRelease` at
`/releases/latest/download/`). Promotion is therefore the switch for Linux
users exactly as for the download buttons, and refuses a release without those
files. The signing key is the `APT_SIGNING_KEY` secret of the `apt-signing`
environment; `scripts/aptRepository.ts` and RELEASING.md carry the reasoning
and the rotation rule. The update notice tells Linux users to use Software
Updater instead of offering a download; on Windows and macOS it installs the
update itself (see [`Source/update/AGENTS.md`](../update/AGENTS.md)).

## Window chrome

**Window chrome is per-platform.** Windows gets Plectrify's own title bar, the
themed surface `WindowLookAndFeel` draws, with square caption buttons; macOS
uses the **native** title bar (`setUsingNativeTitleBar`). Do not port the custom
bar there. A borderless mac window gives up rounded corners, the system shadow,
Spaces, tabbing and full screen — AppKit refuses `toggleFullScreen:` for one,
which is why the maximise control did nothing — and buys only a bar that matches
the page's colours. On macOS `WindowLookAndFeel` is still installed, but only
`getWindowBackgroundColour()` is ever consulted; the title bar follows the
system appearance rather than the UI's theme, and that is the accepted trade.
The web page's edge strips (`WindowResizeHandles`) stay on both: the web view
covers the client area either way.

## The app icon

**The app icon** splits the same way. `ICON_BIG`/`ICON_SMALL` still feed the
Windows resource, while on macOS `cmake/MakeMacAppIcon.cmake` rebuilds the whole
.icns ladder from the same 1024 px art and overwrites JUCE's inside the bundle
(before either script codesigns, so it is inside the seal). That script's header
explains why the generated one will not do; the short version is that JUCE
writes only the sizes it was handed, and the art is full-bleed where Apple's
grid expects margins.

## The crash handler

**Off Windows the crash handler may not allocate or take a lock**
(`CrashLastWords.h`, installed by `CrashReporter.h`; issue #142). The fatal
signal an audio host sees most is glibc aborting on a heap some plugin
corrupted, raised from inside `malloc` with the arena lock held. The handler
used to build its log line with `juce::SystemStats::getStackBacktrace()` and
`juce::Logger`, both of which allocate, so it waited on a lock its own thread
held: the app froze at 0% CPU with nothing logged instead of dying. Now the log
is opened when the handler is installed, `backtrace()` is called once there
(its first call loads libgcc, which allocates), and the handler uses only
`write(2)`, `backtrace()` and `backtrace_symbols_fd()` after arming an
`alarm()` that ends the process should even that get stuck. Keep it that way:
no `juce::String`, no logger, no `printf` in that path. The header has no JUCE
in it so `Plectrify.CrashLastWords` can pin the rule by really crashing a
child; its control case shows a handler that allocates hanging on the same
crash. The line is written past `juce::Logger`, straight to the log's
descriptor. The scan worker installs no handler at all, by design
(`Main.cpp`).
