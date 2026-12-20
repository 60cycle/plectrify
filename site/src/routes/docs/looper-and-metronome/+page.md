---
title: Looper and metronome
description: Record a phrase and play over it, keep the takes worth keeping, and practise against a click with its own tempo, meter and accents.
---

Two practice tools sit at the top of the tools rail, beside **Songs**: the **Looper** and the
**Metronome**. Click an icon to open its panel; click it again to close it. Both keep working
with the panel closed, and a small dot on the rail icon shows what each is doing: the looper's
dot takes the colour of its state and pulses while it is armed or recording, and the metronome's
lights while it is clicking.

Both tools are in the standalone app only. In a DAW, Plectrify leaves them out (see _In a DAW_
below).

## Simple and Expert

Each panel has a **Simple** / **Expert** switch in its header. **Simple** shows what you play
with: the looper's pedal and its buttons, the metronome's tempo and transport. **Expert** adds
the setup underneath — where the looper records from, how it starts, the session archive's
upkeep, the metronome's meter, volume and accents — and the **MIDI learn** switch. Nothing you
set in Expert is lost by switching back to Simple; it is only hidden.

## The looper

One loop, one big switch, in the manner of a looper pedal. The round **pedal** in the middle of
the panel cycles through the states, and the ring around it shows where the playhead is:

```
NEW LOOP → ARMED → RECORDING → PLAYING ⇄ OVERDUB
```

| The pedal says | Pressing the pedal                               |
| -------------- | ------------------------------------------------ |
| **NEW LOOP**   | Arms the looper (or starts recording, see below) |
| **ARMED**      | Starts recording now, without waiting for a note |
| **RECORDING**  | Closes the loop and plays it back straight away  |
| **PLAYING**    | Starts an overdub on top of the loop             |
| **OVERDUB**    | Ends the overdub and carries on playing          |
| **STOPPED**    | Plays the loop again from the top                |

The line under the ring always names what the next press will do: **Next: Overdub**, **Next:
Play**, and so on.

### Recording starts on your first note

With **Auto-arm** on, which is the default, the first press does not start recording. It
**arms** the looper, and recording begins on the first note you play. That keeps the walk from
the screen to the guitar out of the loop: the loop starts on your downbeat, not on a second of
silence. If you want to start through a quiet passage, press the pedal again while it is armed
and recording starts at once.

Under **Expert**:

- **Auto-arm**: **On** waits for your first note; **Off** starts recording the moment you press,
  as most hardware loopers do.
- **Sensitivity**: how loud that first note has to be. **Low** ignores a noisy rig's hiss and
  wants a deliberate strum, **High** catches soft fingerpicking, **Med** sits between them. The
  box beside them takes any level from −70 to −20 dB if none of the three fits.

### Stop, Clear and Undo

Three buttons sit under the pedal:

- **Stop**: stops playback with a short fade and keeps the loop. The next press of the pedal
  plays it from the top. Stop while recording closes the loop without playing it; Stop while
  armed cancels.
- **Clear**: empties the looper, ready for a new loop. Nothing is thrown away: the loop is filed
  under **Sessions** first (see below).
- **Undo**: takes back the last overdub. The button then reads **Redo**, and pressing it again
  brings the overdub back. There is one level of undo — the most recent overdub — and it is
  available once the overdub has ended, while the loop is playing or stopped.

### Limits

A loop can be up to **60 seconds** long. If you are still recording when the minute runs out,
the loop closes itself and starts playing, as if you had pressed the pedal. A take shorter than
a tenth of a second is treated as a mis-press and discarded.

### Before or after the rig

The **Placement** row (Expert) decides what the looper records:

```
Post:  GUITAR IN → [ your modules ] → LOOPER → OUT
Pre:   GUITAR IN → LOOPER → [ your modules ] → OUT
```

- **Post**, the default, records the finished sound — every module, every lane. The loop
  plays back exactly as it sounded, whatever you change on the rack afterwards. This is the one
  for building up a part and soloing over it.
- **Pre** records your dry guitar and feeds the loop back through the rig. Change the amp, the
  drive or the reverb and the loop changes with them, which makes it a way to try sounds
  against the same playing without having to play it again.

## Sessions

Every loop you **Clear** is saved as a session in the list under the pedal, newest first, named
for when it was made (`Aug 6, 14:32`) and showing its length. Click a session to load it back
into the looper. If the looper already holds a loop, that loop is filed as a session of its own
first, so loading never costs you a take. Loading waits while the looper is armed, recording or
overdubbing.

Only **Clear** files a loop. A loop still in the looper when you close Plectrify is not saved,
so clear the ones you want to keep.

Under **Expert**, each session gains three buttons:

- **Rename**: give it a name of your own.
- **Keep** (the pin): a kept session moves to the top of the list and is never removed by
  cleanup.
- **Delete**: asks once, then removes the session and its recording.

**Auto-cleanup** keeps the list from growing without end. While it is **On** (the default), the
oldest sessions past the number in **Keep** are deleted — 20 unless you change it. Kept sessions
are left alone and do not count towards that number. Turn it **Off** to keep every session until
you delete it yourself.

The folder button beside **Sessions** opens the folder they live in. Each session is an ordinary
WAV file, so you can take one into a DAW or an audio editor.

Sessions belong to this computer: they are not part of a [backup](/docs/backup), and a reset
removes them.

## The metronome

A practice click with its own tempo. It is not a transport: it drives nothing else in the rig,
and the looper does not follow it.

### Tempo

The large dial shows the tempo, from **40 to 240 BPM**. You can set it several ways:

- **Drag the dial**: up or right is faster, down or left is slower. Hold **Shift** for fine
  steps of a quarter BPM.
- **Scroll** over the dial: one BPM per step, a quarter with **Shift**.
- **−** and **+** below it: one BPM per press, five with **Shift**.
- With the dial focused, the **arrow keys**: one BPM, a quarter with **Shift**.
- **Tap**: tap the button in time, at least twice. Plectrify averages your last five taps; a gap
  of more than two seconds starts a fresh count. Each tap also restarts the bar, so beat one
  lands where you tapped.

**Play** starts the click and **Pause** stops it. A single click on the dial does the same, since
it is the biggest target in the panel. The click always starts on beat one, and a tempo change
while it runs takes effect without a skipped or doubled click.

### Meter and accents

Under **Expert**, three tiles sit above a row of beat pads:

- **SUB**: subdivision. **No subdivision** clicks on the beats alone; **2**, **3** or **4** add
  quieter clicks evenly between them — eighths, triplets or sixteenths in a bar of quarter notes.
- **BEATS**: beats per bar, from 1 to 12.
- **VOL**: the click's volume, from −40 to 0 dB. Drag across it.

Click **SUB** or **BEATS** to pick from a list. Scrolling over any of the three steps it up or
down.

The pads are the bar, one per beat, and the current beat lights as it plays. Click a pad to cycle
it through **normal**, **accent** and **off**; scroll over it to step up or down. The default is
an accent on one and the rest normal. Accented beats click higher and louder than normal ones, and
subdivisions are quieter still. Because every beat has its own level, the pattern can be
anything: a 3+3+2 feel over eight beats, or every beat muted but the first, so you practise
holding time against an implied pulse. Changing the number of beats keeps the accents you set;
new beats come in as normal.

### Where the click goes

The click is mixed into Plectrify's output after the rack and after the looper, just before the
master output. So:

- You hear it wherever you hear your guitar, and the master volume and the **MUTE** pill apply to
  it too.
- It is never recorded into a loop, in either placement.
- It is not delayed by your plugins. If your chain adds latency, the click is heard that much
  ahead of your processed guitar.

Tempo, beats, subdivision, accents and volume are remembered between launches, with this
computer's audio setup. The click itself always starts paused.

### Songs and the metronome

The metronome has a single tempo of its own. [Songs](/docs/scenes-and-songs) do not carry a
tempo, and choosing a song does not change it.

## Full screen

The looper and the metronome each have a **Maximize** button in the panel header. It fills the
window with the tool, drawn large enough to read from where you stand: the pedal with **Stop**,
**Clear** and **Undo**, or the tempo dial with **−**, **Tap**, **+** and **Play**. The setup rows
and the session list stay in the docked panel. **Close (Esc)** returns to the rack.

Clicking another tool on the rail while maximized swaps it onto the full screen.

## Pedals and MIDI

Both tools can be played from a MIDI footswitch. Switch the panel to **Expert** and turn on **MIDI
learn** at its foot, click the control you want to map, then press the switch. On the looper
that is the pedal, **Stop**, **Clear**, **Undo** and **Maximize**; on the metronome, **Play**,
**Tap**, **−**, **+** and **Maximize**. A mapped looper switch brings the looper up full screen
as it acts, and a mapped metronome switch does the same for the metronome, so the state you just
changed is in front of you. Tap tempo works from a pedal even with the panel closed. See
[MIDI](/docs/midi) for the rest.

## Auto Standby

A looper that is armed, recording or playing, or a metronome that is clicking, keeps
[Auto Standby](/docs/audio-setup) from parking the rig. You can stop playing over a loop without
it going to sleep under you.

## In a DAW

The plugin build of Plectrify has neither tool, and its tools rail does not show them. Your DAW
already has a metronome locked to the project tempo, and records to its own timeline, which is
where audio recorded in a session belongs. Plectrify's own versions are not synced to the DAW's
tempo, so they would only add a second click drifting against the first, and loops the project
knows nothing about. See [Plectrify in your DAW](/docs/in-your-daw).
