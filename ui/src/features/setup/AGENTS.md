# AGENTS.md — `ui/src/features/setup/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## A first launch chooses its own audio device

**A first launch chooses its own audio device.** With no `audio_settings.xml`,
JUCE's default is the OS's default, which on Windows is shared-mode WASAPI on
the built-in devices — a webcam microphone thirty milliseconds late. A guitarist
who hears that first has already decided what the app is. So
`chooseFirstRunAudioDevice` prefers ASIO where the machine offers it (falling
back the moment it fails to open — a listed driver is not an openable one, and
the wrong device beats no audio), takes the first block size lasting at least
5 ms rather than the smallest on offer (too large feels slightly slow and still
plays; too small crackles, and a rig that crackles reads as a broken app), and
switches on every input channel the interface has. Both rules are pure functions
in `Source/app/AudioSetupRules.h` with a CTest of their own, and the _same_
recommendation is reported over the bridge so the wizard's "recommended" mark
cannot drift from what the engine would have done. None of it ever runs against
an existing setup: that one is the user's, however odd it looks from here.

## The wizard

**What the engine cannot choose, a wizard asks** (`ui/src/features/setup/`),
once, on the launch after a fresh installation. The audio device is the one
thing standing between installing Plectrify and hearing a guitar, and the native
`AudioDeviceSelectorComponent` asks all of it at once, in driver vocabulary, in
a grey OS dialog: driver family, device, channel mask, block size — four
questions answerable only by someone who already knows the answers. So the
wizard asks three, in the order a player can answer them, and the native dialog
stays for everything else (channel masks, exclusive modes, MIDI) under
Settings → **Advanced audio…**, with **Audio setup…** above it as the way back
into the wizard.

The step that earns the whole thing is the second one. _Which jack is your
guitar in?_ is unanswerable by anyone — interfaces number their jacks from 1 and
their drivers from 0 — and getting it wrong is silence with nothing on screen to
explain it. So it is not asked: `InputProbe` meters every input channel, the
player strums, and `detectInputChannel` says which jack it heard. That rule is
pure and tested, and deliberately **not** "the loudest channel": something is
always loudest, and a detector that always has an opinion is one that
confidently selects the webcam microphone. A channel has to clear an absolute
floor _and_ stand ×4 above the runner-up, and until both hold the honest answer
is none. It reads a **running maximum** per channel, not a live level — a strum
is one moment and the poll runs at 15 Hz — and the choice is committed the
instant it is made rather than on Next, so the rig comes alive under the
player's hands as the wizard says it heard them.

Three things keep it from being an obstacle. It is **skippable at every step**,
and skipping records the same `setupCompleted` that finishing does: a player who
waved it away must not meet it again next launch. It waits for
`engine.settingsReady()` before deciding it is owed at all — `subscribeAppSettings`
replays the _defaults_ to a subscriber before `settings.json` has come back, and
the default of `setupCompleted` claims this machine is new, so acting on it
would greet every existing user with a welcome screen for half a second. (Same
reading as `starterInstallAttempted`: a stored settings object with no such
field belongs to a machine that has been played on.) And its bridge surface is
the ordinary shape — `subscribeAudioDevices` / `refreshAudioDevices` /
`setAudioDevice` as state plus a partial change, `watchInputLevels` /
`subscribeInputLevels` as an armed stream — with `MockEngine` implementing all
of it against a synthetic two-interface machine, so the wizard is buildable in
`pnpm dev` with no hardware at all.

`refreshAudioDevices(true)` re-enumerates the driver families, which on Windows
loads every installed ASIO driver in turn: slow, occasionally a vendor dialog,
and therefore what a Refresh button sends and never what an opening panel does.
`setAudioDevice` never answers with a result — the engine re-pushes what the
driver actually settled on, because a rate or block size the hardware refuses
comes back as the nearest one it took.
