---
title: Levels, the tuner and mute
description: The status bar from a player's side — input and output gain, the meters, the MUTE pill, the tuner, each module's level and trim, auto level, and the output limiter.
---

The bar along the bottom of the window is everything about level in one row. From left to right:

```
IN ▬▬▬|▬▬ -18  GATE  │   E2  ───|───  +3c   │  LEVEL RIG AUTO  MUTE  LIMIT  OUT ▬▬▬|▬▬ -9
   input side        │       tuner          │               output side
```

Click a pill to use it. Hover one and its settings slide out above it; the panel stays up while
the pointer is anywhere on the bar, and the rack dims behind it so the panel is easy to find.

The **GATE** pill beside the IN meter is the noise gate, covered in step 5 of
[getting started](/docs/getting-started).

## The IN and OUT meters

Each side is a peak meter with a gain marker on the same track.

- **IN** shows the guitar after Plectrify's input gain, before the noise gate and the first
  module. It is the level the chain is fed.
- **OUT** shows what actually leaves for your speakers: after the master gain, the mute and the
  limiter. While the output is muted, it reads nothing.

The meter runs from −60 dB up to full scale. It turns amber from −3 dB, red at full scale, and
the number beside it is the current peak in dB. When a side clips, the number is replaced by a
red **CLIP** badge that stays for two seconds after the last clip, so you can see it even if you
were looking at the guitar. Click the badge to clear it sooner.

### Setting gain

The thin vertical marker on each track is that side's gain, from −24 to +24 dB:

- **Drag** the marker to change it. Hovering or dragging shows the value.
- **Scroll** over it to move it in half-dB steps.
- **Double-click** it, or click it without dragging, to put it back to 0 dB.

Set the input level at your interface first and use **IN** only for fine trim; see
[audio setup](/docs/audio-setup) for why. **OUT** is the volume knob for the whole rig.

Both gains belong to the machine, not the rig: loading a rig never moves them. The standalone
remembers them between launches; in a DAW they are saved with the project.

## MUTE

The **MUTE** pill sits beside the OUT meter and is always there. Click it and the output fades
out; the pill turns amber. Click it again to bring the sound back. Plectrify never starts
muted, so a mute you forgot about does not carry over to the next session.

Hover the pill for its one setting, a footswitch: click **MIDI learn**, then press the switch
that should mute the output. Once learned, the button shows the switch; click it to clear it. A
mute footswitch works whatever is on screen, even with a dialog open, because a panic control
that a dialog could swallow is not one. See [MIDI](/docs/midi) for the rest of the footswitch
setup.

### The four reasons the output goes quiet

Your mute is one of four. Each is separate, so none of them can switch off another, and each
fades rather than cuts, so none of them pops:

| Reason              | When                                                                 | What you see                                                                    |
| ------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Your mute**       | You clicked **MUTE** or pressed its footswitch                       | The **MUTE** pill is amber                                                      |
| **A rig loading**   | A rig is being loaded, or the rack is being rebuilt                  | The loading dialog: **Loading** and the plugin's name, with a count             |
| **Standby**         | **Auto standby** is on and the guitar has been quiet for long enough | A **Standby** screen over the rack, and **ZZZ**, **PARKED** or **WAKING** on IN |
| **The stage tuner** | The full-size tuner is up                                            | The full-size tuner over the rack                                               |

The **MUTE** pill only ever shows your own mute. If the pill is grey and you hear nothing, look
for one of the other three: something on screen will say which.

A rig load holds the output silent from just before the old chain is taken down until a moment
after the last plugin of the new one is ready, so a plugin settling in does not reach your
speakers. If a plugin never finishes loading, the sound comes back on its own after two minutes
rather than leaving the rig silent.

### Auto standby

With **Auto standby** switched on (standalone only, off by default), a rig left quiet is suspended
and muted, and the IN meter's readout says **ZZZ**, or **PARKED** once its plugins are unloaded;
**WAKING** while it comes back. Playing wakes it. See
[Auto Standby](/docs/audio-setup) on the audio setup page.

## The tuner

The middle of the bar is the tuner. It listens to the guitar before input gain, the noise gate
and every module, so it works whatever the rack is doing and you do not have to bypass anything
to tune. It shows the note with its octave (**E2**, **A2**…), where you are against it, and how
many cents sharp or flat. The figure turns to the accent colour as you come within a few cents.
The tuner is set to A = 440 Hz.

Click the tuner to switch its readout on or off. Tuning from the bar never mutes the output, so
you can tune quietly or loudly as the room requires.

Hover it for its settings:

- **Tuner**: **Needle** or **Strobe**.
- **Precision**: **×1**, **×2** or **×4**.
  - For the needle it magnifies the middle of the scale. The needle still covers 50 cents either
    side, but at **×2** and **×4** more of the width goes to the last few cents, where tuning
    actually happens. **×1** is a plain, even scale.
  - The strobe has two rows, the second four times finer than the first: one for getting close,
    one for the last fraction of a cent. Higher precision resolves finer but drifts faster, and
    on the higher strings the finer row stops moving once it would only be showing noise. A
    strobe that is standing still is in tune.
- **Full size**: **Show** puts a large tuner over the rack, readable from where you stand.

If your system asks for reduced motion, the strobe is replaced by the needle, with a note in the
panel saying so; your choice of **Strobe** is kept for when that changes.

### The full-size tuner

The full-size tuner is the stage version: the same readout, filling the window. It **mutes the
output** while it is up, the way a tuner pedal does, so you can tune between songs without the
audience hearing it. Click anywhere to close it; the bar's tuner slot says **Click anywhere to
close** as a reminder.

Raise it from **Full size → Show** in the tuner's panel, or from a footswitch: the piano-key
button beside **Show** learns one. Press the same switch again to close it.

## Module levels and trim

Every module has a level stage of its own, right after its plugin. Hover a module and its
**level bar** appears above the card: a meter of what the module puts out, and a marker for
its **trim**, from −24 to +12 dB.

- Drag the marker, or scroll over it, to set the trim in half-dB steps; double-click it for
  0 dB.
- The label on the left says **OUT**, or **AUTO** in the accent colour when auto level set the
  trim. Setting it by hand makes it yours again.
- The figure on the right is the trim in dB.

Trim is how you even out a chain without touching a plugin's own controls: a fuzz that jumps
10 dB when you switch it on, a reverb that comes out quieter than it goes in. It sits after the
plugin, so turning a module down here does not change how hard that plugin is driven, only how
hard it drives the next one. The trim is saved with the rig. While a module is bypassed its trim
waits, dimmed on the bar, and the signal passes untouched.

### CLIP on a card

A module that goes over full scale shows a red **CLIP** badge in its header, and it stays there
until you deal with it, so a clip in the middle of a song is still visible after it. Click it:
the badge clears and the level bar opens, because that is where the fix is. Setting the trim by
hand clears it too.

To see every module's level at once rather than one at a time, switch on **Show all levels** in
the **LEVEL RIG** pill's panel.

## Auto level

Getting every module to a sensible level by ear is slow, so Plectrify can measure the whole rig
while you play and set the trims for you.

### LEVEL RIG

Click **LEVEL RIG** on the status bar and play for a few seconds, the way you will play the song.
The pill says **KEEP PLAYING…** and fills up as it hears enough. It counts only the time you are
actually playing, so stopping to think does not spoil the measurement; it just waits. Click the
pill again to cancel.

When it has heard enough, it sets every module at once:

- A module that comes out quieter than it goes in is brought back up, so switching it on never
  drops your level.
- A module that adds level keeps its push, so a boost in front of an amp still drives it. Only
  once its peaks get close to full scale is it brought down, and never below even.
- Nothing is left clipping.
- The **OUT** level is set to a comfortable playing volume.

While it listens and for a few seconds after, every card shows its level bar, and each module
it changed is highlighted with the change it made. A message at the bottom lists what moved,
**Levels set: …**, with **Undo** to put it all back. If nothing needed changing, it says
**Levels are fine — nothing to change**.

Bypassed modules, missing ones and lanes you cannot hear are left alone.

### Automatic levelling

The **Auto level** switch in the pill's hover panel makes Plectrify listen again by itself
after you add, remove, replace or move a module, or change the split routing. It does not
re-level after you turn a knob, bypass a module or change a trim — you turning something up is
not a reason to turn it back down — and it does not re-level a rig you load, because a saved rig
carries its own trims.

The automatic pass is deliberately modest: it only turns down a module that clips, and adjusts
the **OUT** level to match. Every other module stays as you set it, so adding a pedal never
moves a sound you already dialled in. It offers **Undo** the same way, and stays quiet when
there was nothing to change.

Auto level is **off** until you switch it on. The small tag on the pill says which: **AUTO**
while it is on, **OFF** while it is not. **LEVEL RIG** works either way.

## The output limiter

The standalone app has a limiter as the very last thing before your interface. It holds peaks
under −1 dBFS, so a runaway feedback patch or a plugin misbehaving cannot blast your speakers or
your ears; a plugin that puts out garbage instead of sound is silenced there too. It adds no
latency.

It is meant as a safety net, not part of your tone. When it is working hard enough to matter, a
**LIMIT** pill appears beside the OUT meter with how far it is pulling the level down, for
example **LIMIT −2.5**. If you see it often, the rig is running hot: lower **OUT**, or click
**LEVEL RIG**.

In a DAW there is no limiter: whatever the track does after Plectrify is your DAW's business, so
the **LIMIT** pill never appears there.

## In a DAW

The plugin build has the same status bar with two differences, both noted above: no limiter and
no Auto standby. **MUTE**, the tuner, module levels and auto level all work as described.
