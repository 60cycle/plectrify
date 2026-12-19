# AGENTS.md — `Source/plugin/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## The plugin build

**The plugin build** (`juce_add_plugin(PlectrifyPlugin ...)` — VST3
everywhere, plus AU on macOS for Logic and GarageBand, the hosts that load no
other format; the same `PLECTRIFY_ENGINE_SOURCES` and one
`plectrify_configure_target()` function, so the targets cannot drift on
definitions; `JUCE_ASIO` stays app-only) takes over the
`AudioProcessorPlayer`'s job in
`prepareToPlay`/`processBlock`, honouring the graph's suspension under its
callback lock exactly as the player did. Buses are mono-or-stereo in, stereo
out; the router always taps channel 0 (the DAW routes; the graph's render-time
clamp covers mono). The engine publishes graph latency on a diff every tick →
`setLatencySamples`, so the DAW's delay compensation tracks the chain — the
standalone's no-op keeps its behaviour unchanged. Host MIDI is collected
lock-free in `processBlock` and flushed to the page's `midiEvents` stream on
the engine tick with `MidiInputManager`'s exact coalescing rule, so MIDI learn
works unmodified — except in Logic, deliberately: the AU registers as a plain
effect (`aufx`, not JUCE's default `aumf`) because Logic files
"MIDI-controlled Effects" outside the Audio FX menu on audio tracks, the one
place a guitar rig must appear, and an aufx receives no MIDI there.
Discoverability wins; the trade is documented at the `AU_MAIN_TYPE` line in
`CMakeLists.txt`, and auval warns about the pairing and passes. **The editor
resizes by handles the page draws**, in both plugin formats
(`EditorResizeHandles` → `setEditorSize` → `HostServices::handleSetEditorSize`
→ the editor's `setSize`, the plugin-initiated resize every host honours,
GarageBand included). Two separate reasons converge on that. The AU has no
alternative at all: AUv2 gives a host no way to learn a view is resizable, so
no AU host offers a border drag, and JUCE's own corner grip sits beneath the
native web view. A VST3 host does offer one (`IPlugView::canResize` is a real
contract) — but its border is a hairline that the web view abuts, and the view
swallows every pointer event a step inside it, so the only place that resizes
is a two-pixel line the user has to hunt for. That is exactly why the
standalone draws `WindowResizeHandles` over its own edges, and the handles here
are the same idea with the other half of the mechanism: no hosted editor has an
OS sizing loop to hand the drag to, so these track the pointer themselves and
stream a size per animation frame. Right and bottom only — a plugin may ask its
host for a *size* and nothing more, so a left or top drag could not hold the
opposite edge still — with the corner the one visible affordance. The plugin's
WebView2 profile is `WebView2-Plugin`, never the app's — two processes must
not share a profile lock. `moduleResourceDir()` in `AppPaths.h` is what lets
`provideUiResource` and the bundled-plugin directory resolve inside either the
exe's folder or a plugin bundle's `Contents/Resources` (`.vst3` and
`.component` alike).

## Host-saved state

**Host-saved state.** `getStateInformation` persists one JSON document
(`PlectrifyEngine::currentHostState()`): the rack in `applyRigEntries`' shape,
the split topology, the page's session blob, the fixed-node settings the
standalone keeps in `audio_settings.xml`, and the editor size. VST3 hosts may
ask off the message thread, so the engine keeps a capture cache refreshed on
its tick (rate-limited to ~2 s — a capture serializes every plugin's state)
and captures fresh when asked on the message thread. `setStateInformation`
applies through the ordinary rig-apply path under the load mute and its
watchdog; the load generation makes the latest state win over one still
applying. The page's session metadata rides the same document instead of
`working-rack.json`: the plugin build's page uses the `writeSession` /
`readSession` bridge events (engine memory), because a global file would be
fought over by two instances and dies with no one to read it when the DAW
project moves machines. On restore the plugin's page **adopts** the session's
metadata without re-applying the rack — the engine's rack is already live, and
rebuilding it on every editor open would cut audio.

## What the plugin declines

**Six things the plugin does not offer**, each declined through
`HostCapabilities` so the page hides the surface and the engine drops the work.
Auto Standby, because offline render and freeze are the host's business. The
**metronome**, because the DAW has one locked to the project tempo and this one
is not — host-tempo sync is unbuilt, so all it could add is a second click
drifting against the host's. The **looper**, because the DAW records to the
timeline where the player actually wants the audio, while this one writes a WAV
into the shared data root the project cannot carry — and because it preallocates
~46 MB of loop buffer per instance, the largest thing the plugin does with
memory on a session with a Plectrify per guitar track. And the **feedback
guard**: the acoustic loop is real when tracking live through a DAW, but
sustained program material reads as "audible and not falling" and nothing ever
releases the latch by design, so a trip during an offline bounce silently mutes
the rest of the render with the clearing pill possibly behind a closed editor.
And **backup and restore**, because the archive is the *global* data root while
a DAW session's rack rides its project document instead — so Back up would
archive rigs and settings this instance is not playing, and Restore would
replace them under every other Plectrify in the session at once, mid-render,
with no way to tell the other editors what happened. It belongs where there is
one instance and one session. And the **in-app update** (`selfUpdate`), because
it ends by quitting the process to let the installer replace the files, and
the process is the DAW — which also has the very bundle the installer replaces
loaded; the notice keeps its browser "Download" button there. The tuner remains.

Declining a tool takes its **node out of the chain**, not just its panel off the
screen: `RackProcessor::setToolAvailability` is called from the engine's
constructor, before anything prepares the graph, because `AudioProcessorGraph`
prepares and renders every node it owns whether or not it is connected — so a
looper that is merely unwired still pays for its buffers. What each tool's
setters and getters *store* is untouched, and `buildHostStateJson` still writes
and reads every key, so one host's document round-trips through the other
unchanged. The MUTE pill is never gated with the guard above it: a hand mute is
a panic control every host owes the player.

## Packaging and what is still to come

Both release pipelines ship the plugin self-contained (`ui/` + the bundled NAM
in `Contents/Resources`): the Windows installer behind a default-on task into
`{commoncf64}\VST3`, the mac artifact as one installer pkg that always
installs every build — app to `/Applications`, sealed `Plectrify.vst3` to the
machine-wide `/Library/Audio/Plug-Ins/VST3`, sealed `Plectrify.component` to
`/Library/Audio/Plug-Ins/Components`. A pkg rather than a DMG because
that folder does not exist on a Mac that never had a VST3 installed (stock
macOS creates `Components` and `HAL` under `/Library/Audio/Plug-Ins`, never
`VST3`), so a disk image's drag target dangles on exactly the machines a first
install meets; `customize="never"` makes an app/plugin version skew
unrepresentable, the Windows `[InstallDelete]` promise by other means. The
Steinberg VST3 SDK notice electing GPLv3 is in `THIRD_PARTY_NOTICES.md`,
ASIO-notice pattern. Still to come: out-of-process scanning *inside a DAW* —
the standalone scans in a worker process (see [`Source/plugins/AGENTS.md`](../plugins/AGENTS.md)),
but Rescan from the plugin still loads plugins in-process, where a crashing
plugin takes the host down, because the bundle ships no executable to launch.
