# AGENTS.md — `Source/audio/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## Noise gate

`NoiseGate` (`Source/audio/NoiseGate.h`, owned by the router) — the built-in
noise gate, last thing in the router: after input gain and after both meters,
before the first module. It is a **downward expander on the clean guitar
signal**, where a pedalboard puts a gate and for the same reason: the gap
between a played note and the pickup's hum is widest before the amp's
compression pulls the two together, and whatever the amp sim then amplifies
has already been quietened. A peak detector (instant attack, 20 ms decay)
because the IN meter the threshold is set against is a peak meter; opens at
the threshold, closes only after sitting 6 dB under it for the whole hold.
What closed *means* is the **shape**: soft and firm are expander slopes (2
and 4 dB of attenuation per dB below the close threshold), easing a dying
note out at a multiple of its own decay; hard is the classic gate, straight
to the floor. The floor is the **range** (10–70 dB), which is also how far
the gain has to climb when opening and so the main thing that decides
whether the opening clicks. Gain moves at the user's attack and release,
both in constant dB per second over the range; switching it off has its own
30 ms ramp back to unity whatever the attack says, and switching it on over
silence closes at the release rate like any other close. The first version fixed attack at 0.5 ms and
the slope at 6 and was heard as cutting off and switching on abruptly —
which is why all three are controls now. Threshold, shape, attack, hold,
release and range are the controls (`noiseGate*` on `StatusState`, mirrored
in `ui/src/lib/engine/noiseGate.ts` — keep its ranges and the shape codec in
step with the header); hysteresis and the detector are fixed. Persisted in
`audio_settings.xml` and the plugin's
host-saved document alike; offered by both hosts, so no capability gates it.
It sits after the meters on purpose: the IN meter shows what the gate hears,
and auto-standby keeps watching the real input rather than a gate closed over
it. The page's GATE pill beside the IN meter is the mute pill's mirror — click
for on/off, hover for the slideout — and doubles as the lamp: bright while
open, dimmed while closed, so a silent rig can be told from a dead cable.
The slideout has the same Simple/Expert switch as the looper and metronome
(`noiseGateViewMode`): Simple is on/off and the threshold, which is the
whole job on most rigs; Expert reveals shape, attack, hold, release and
range behind the shared slide reveal.
`Plectrify.NoiseGate` pins the behaviour against synthetic signals.

## Output level and the feedback guard

`OutputLevelProcessor` (same header) — fixed final node: master gain, meter,
and **five independent mute reasons** (MIDI tuner, rig load, standby, feedback
guard, the user's own mute), each its own atomic so none clears another's. The
feedback guard is the only *latching* one: nothing in the engine ever releases
it — a rig is an acoustic loop, so an automatic release would just re-enter
it. The status bar's `MUTE` pill is the only way out, and the click is the
player saying they have turned something down.

The user's mute is deliberately **not** that latch written by hand: disarming
the guard drops the latch, and a rig muted on purpose must not come back up
because of it. It is the one mute reason the page owns outright
(`StatusState.outputMuted`), it is transient — no session starts muted — and
the guard stands down while it is engaged, since nothing reaches the speaker
for a loop to close through. The `MUTE` pill is always on the bar, amber for a
hand mute and red for a trip; the guard's on/off, its explanation and the
mute's own MIDI learn (`outputMute`) live in a slideout above it, built like
the tuner's. That footswitch is ungated in both directions — a panic control
that a modal could swallow is not one.

**Loudness is not the test, and assuming it was is what made the first version
useless.** It required RMS ≥ -3 dBFS, on the theory that a runaway loop
saturates. Real feedback often does not: a high-pitched squeal is close to a
sine, and one sitting at -8 dBFS peak is about -11 dBFS RMS — painful, and
nowhere near that threshold. What actually separates feedback from playing is
that it does not *move*: a note decays, a chord changes, a loop finds its level
and holds it. So the slow path looks for a level that is audible (≥ -20 dBFS
RMS, above a high-gain amp sim's idle hiss, which is itself perfectly steady)
and does not *fall* — never sagging more than 4 dB below its own running peak
— for 1 s. The saturated case keeps a fast path of its own at 0.3 s.

**Rising is free, and that is half the speed.** An earlier version asked for a
level confined to a window, which meant a squeal that took half a second to
build restarted the count the whole way up and was charged the build time on
top of the dwell. Only a drop ends a run now, so counting starts the moment
the loop crosses the floor. The sag allowance and the dwell are the two dials:
raise either if playing ever trips it, lower the dwell if it feels slow.

Detection reads the *incoming* buffer, ahead of the fader and the mute ramp,
and stands down whenever another mute reason is engaged — a half-built chain
during a rig load is not evidence of anything. Arming is persisted in
`audio_settings.xml`; the latch deliberately is not. It is **off by default**
and labelled Beta in its slideout while the detector is still being tuned
against real rigs: a guard that mutes a rig it should not is worse than one
the player turned on deliberately. Both defaults — the atomic's initialiser
and `audio_settings.xml`'s fallback — must agree, plus the page's
`defaultStatus`.

## Module levels, auto level and the output limiter

Every slot carries a **level stage** (`ModuleLevelProcessor`,
`Source/audio/ModuleLevel.h`) wired directly behind its plugin in every chain
`rebuildConnections` builds — serial, before a split, inside a lane. It
applies the module's **trim** (`Slot::trimDb`, −24 to +12 dB, ramped, saved
with the rig as `trimDb` and absent at 0) and meters what the module puts out
after it: a post-trim peak and an over-full-scale flag, reported on the status
tick as one string (`moduleLevels`, `"id,peak,clip;…"` — the payload stays
scalar-only). Each reading names its module: keyed by slot order it was only
good for one rack revision, and a dragged trim bumps the revision faster than
the page sees it, so the page dropped most readings and the meter stuttered. The stage
is a node of its own rather than gain inside the plugin's node so a missing or
bypassed module still has one: a bypassed or missing module's stage passes at
unity (`syncLevelNode`), so switching a module off never leaves its trim
behind on the signal. Setting a trim is an atomic and needs no suspension.

**Auto level** measures and the page decides. `startLevelCapture` arms a
shared `LevelCaptureGate`; from then on the input router marks each block as
played or not (its input peak over −40 dBFS) and every capture point — the
router after the noise gate, each level stage *before* its trim, the output
before the master gain — accumulates peak and RMS only over played blocks, so
the capture waits for the guitar however long that takes and silence never
drags an average down. A new generation resets every point lock-free.
`levelCaptureSeconds` on the status tick counts the playing; the page reads
the figures with `readLevelCapture` → `levelCaptureRead`. The rules that turn
them into trims and an output level are pure TypeScript
(`ui/src/lib/engine/autoLevel.ts`, pinned by its tests): walk the chain in
signal order and carry each change forward. Each of the two passes has one
fixed rule (`levelModeFor`) — no modes, no loudness choice:

- The **automatic pass**, armed by the page's controller
  (`ui/src/features/levels/`) after any change to the chain's modules or
  routing — never after a knob, a bypass or a rig load (a saved rig carries
  its own trims) — **only turns down a module that goes over full scale**
  (`hot`). Adding a pedal must not move a sound the player already set. It
  can be switched off (`AppSettings.autoLevel`, on by default).
- A click on the status bar's **LEVEL RIG** pill **gain-stages** the whole rig
  (`stage`):
  every module is set afresh from its plugin's own output, one that comes out
  quieter than it goes in is raised to unity, and one that adds level keeps
  its push until its peaks pass −6 dBFS, where it is brought down to that
  mark but never below unity. There is deliberately no "every module at
  unity" rule: it was LEVEL's first version, and it took the push out of every
  boost in front of an amp, so a levelled rig sounded different rather than
  just even.

Both then aim the output gain at one fixed playing level (−23 dBFS RMS)
without pushing the loudest peak more than 2 dB into the limiter, apply
everything in one `setModuleTrims` and offer one Undo. A module's level bar
shows on hover, held open by its CLIP badge or a drag, or on every card at
once (`AppSettings.moduleLevelBars`, off by default).

Those two switches are auto level's only preferences, and they live in the
LEVEL pill's hover slideout (`LevelPanel`, built like the mute's), not in
Settings and not on the pill's click: they are set once, while levelling the
rig is what a player reaches for, so the click levels. The label is that verb,
LEVEL RIG, and a small tag after it is auto level's state — AUTO in the
accent, or a muted OFF — while the pill itself stays the idle grey, since auto
level is on by default and a pill tinted all evening stops being read. While a
capture runs the pill turns accent, says KEEP PLAYING… and a click cancels it.
The look was chosen from five variations; a pill that only said LEVEL with a
lit dot did not tell players what it did or what state it was in.

The **output limiter** (`OutputLimiter`, in `OutputLevelProcessor` after the
gain and mute ramp, before the meter) is a linked-stereo brickwall at −1 dBFS
with instant attack and a 150 ms release, no lookahead and so no latency. It
first turns non-finite samples into silence, so a plugin that emits NaN cannot
take the interface with it. Standalone only (`HostCapabilities.outputLimiter`):
in a DAW the track's own processing comes after Plectrify. Its gain reduction
rides the status tick as `limiterReductionDb` for the bar's LIMIT pill. Tests
that drive the output to full scale on purpose turn it off
(`setLimiterAvailable(false)`).
