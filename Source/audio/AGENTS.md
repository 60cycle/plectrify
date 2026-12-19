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
