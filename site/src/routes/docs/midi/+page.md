---
title: MIDI control
description: Put rigs, scenes, the tuner, the looper and any knob under a footswitch, and let a MIDI-aware plugin hear your expression pedal.
---

## Connecting a controller

There is nothing to choose. Plectrify opens **every MIDI input on the computer** and listens to
all of them at once, so a foot controller, a keyboard and a USB pedal can all be plugged in
together.

To check what it found, open **Settings** in the sidebar and click **MIDI**. The first heading,
**Controller**, names the first input it has open (with a count when there are more), or says
**None detected**. Open it for the full list. Inputs are checked every couple of seconds, so a
controller you plug in shows up by itself; **Refresh** checks again straight away.

On Linux, a Bluetooth controller that drops out and reconnects is opened again by itself, with no
restart needed.

## How a press is read

Plectrify reacts to three kinds of MIDI message, and treats each one as a press:

| Message            | Counts as a press when                         |
| ------------------ | ---------------------------------------------- |
| **Control change** | its value is 64 or more; below 64 is a release |
| **Program change** | always                                         |
| **Note**           | always (note-on; note-offs are ignored)        |

What gets remembered is the message's kind, number and channel, never its value, so one learned
switch reads like `CC 25 · ch 1`, `PC 5 · ch 1` or `Note C#2 · ch 10`. Program numbers are shown as
MIDI sends them, counting from 0, so a pedal that calls it program 1 may show up as `PC 0`. Notes
are named with middle C as C3.

A **momentary** footswitch, sending 127 when pressed and 0 when released, fires once per press.
Two setups do not:

- A switch that sends 127 on both press and release fires twice.
- A **latching** switch that alternates 127 and 0 fires on every other press, because each 0 is a
  release.

If your controller lets you choose, set footswitches to momentary, or have them send a program
change or a note. The one exception is a switch mapped onto a plugin's own on/off control, which
follows a latching switch's position; see below.

## What you can map

Every mapping is learned the same way: click the control's learn button, then press the switch.
Where that button lives depends on what you are mapping:

| Mapping                                                 | Learned in                              | Saved with |
| ------------------------------------------------------- | --------------------------------------- | ---------- |
| Rig A to Z, previous and next rig                       | **Settings → MIDI → Rigs**              | the app    |
| Scene 1 to 10, previous and next scene                  | **Settings → MIDI → Scenes**            | the app    |
| The full-size tuner                                     | the tuner in the status bar             | the app    |
| The output mute                                         | the **MUTE** pill in the status bar     | the app    |
| The noise gate on/off                                   | the **GATE** pill, in its Expert view   | the app    |
| Looper: main switch, Stop, Clear, Undo, Maximize        | the **Looper** tool, in its Expert view | the app    |
| Metronome: play, tap tempo, tempo down and up, Maximize | the **Metronome** tool, in Expert       | the app    |
| Songs: previous, next, Maximize                         | the **Songs** tool, in its Edit view    | the app    |
| A knob or switch on a module                            | the module card, in Edit mode           | the rig    |
| A module's on/off                                       | the module's options menu, in Edit mode | the rig    |
| Making one lane of a split the active one               | the lane's menu, in Edit mode           | the rig    |

"The app" means the mapping holds whatever rig is loaded. "The rig" means it belongs to that rig
and comes back when the rig is recalled; it is not part of a [patch](/docs/patches). Both kinds
are included in a [backup](/docs/backup).

Only one learn listens at a time. While one is waiting for a press, the other learn buttons do
nothing, and incoming MIDI does not trigger anything else, so the press you are teaching cannot
also switch a rig.

## Rigs and scenes

**Settings → MIDI** has a **Rigs** and a **Scenes** heading. Each says how many of its switches
are mapped, and opens to a row per action: **Previous** and **Next** at the top, then one row for
every position, **Rig A** to **Rig Z** and **Scene 1** to **Scene 10**.

Positions follow the order of your list, like the keyboard shortcuts: **Rig A** is the first rig,
the one the A key recalls, and **Scene 1** is the current rig's first scene. Every row is there
whether or not a rig or scene exists at that position yet, so you can program a controller once
and grow into it. **Previous** and **Next** wrap around at the ends.

To map a row, click **Learn**. It changes to **Listening…**; press the switch and the binding
appears in its place. Click a mapped row to clear it, or press Escape to stop listening. A switch
can drive only one action here: learning it onto a second row takes it off the first. **Clear
all** at the foot of each list drops every mapping in it, previous and next included, after asking
first.

Rig and scene switching from the floor works in **Perform** mode only, exactly like the keyboard
shortcuts: a press there switches straight away, with no confirmation to answer. In **Edit** mode
those presses are ignored. Pressing the rig that is already loaded does nothing, so a double tap
cannot drop your sound while the chain rebuilds. Song switching (previous and next song) follows
the same rule. See [scenes and songs](/docs/scenes-and-songs) for what those switch.

## The tuner, the mute and the noise gate

These three are learned where they live, in the status bar, rather than in Settings. Hover the
control to slide its panel out:

- **Tuner**: next to **Full size**, the piano-keys button learns a switch. Its tooltip shows the binding;
  click it again to clear it.
- **MUTE**: the panel holds a **MIDI learn** button.
- **GATE**: the **MIDI learn** button is in the panel's **Expert** view.

The mute is the panic switch, so its press is always obeyed, whatever is on screen, in both
directions.

### The full-size tuner mutes the output

A tuner switch raises the **full-size tuner** over the rack and **mutes the output** while it is
up, the way a tuner pedal does. Press the same switch, or click anywhere, to close it and get
your sound back. **Full size → Show** in the tuner's panel does the same without a pedal. The
small tuner in the status bar never mutes anything.

## The looper, the metronome and songs

Each of these tools has a **MIDI learn** switch at the foot of its panel. Turn it on and the
tool's own buttons become the targets: it reads **Click a button to map**, then **Press a
switch** once you have picked one. To map the looper's Stop switch, you click **Stop** and press
the pedal. The panel's **Maximize** button can be mapped the same way, to put the tool on the
whole screen and take it down again. The mode stays on so you can map the next button; click the
switch again to leave it.

The switch is shown in the **Expert** view of the looper and the metronome, and in the **Edit**
view of **Songs** once there is at least one song. More about the tools themselves is in
[looper and metronome](/docs/looper-and-metronome).

## Knobs, modules and lanes

These mappings belong to the rig, and are learned in **Edit** mode:

- **A knob or switch**: open the module's options (the **⋮** button under the card) and choose
  **Controls**. Hover a knob and click the piano-keys button beside it, **Learn MIDI control**, then
  move the pedal or press the switch. Meters cannot be mapped.
- **A module's on/off**: in the same menu, **On/off trigger → Learn**. Every press bypasses the
  module or brings it back.
- **A lane**: open the lane's menu (the **⋮** on its tag) and use **MIDI trigger → Learn**. A
  press makes that lane the active one in its split, switching the split to one lane at a time if
  it was mixing.

A knob that takes a range, such as gain or a wah's position, only learns a **control change**,
and follows it all the way: 0 is the bottom of the knob's travel and 127 the top. An expression
pedal is the obvious match.

A knob mapped as a **switch** learns any press. With a control change, it follows the switch's
position, 64 and above on and below 64 off, so a latching footswitch works naturally. A program
change or a note toggles it on each press.

Once learned, these mappings work in Perform and Edit mode alike.

### Rig mappings come first

A switch learned onto a knob, a module or a lane in the loaded rig takes that switch over. If the
same switch is also mapped in Settings, say to **Next rig**, the rig's own mapping wins for as long
as that rig is loaded, and the Settings mapping does nothing. Learning a switch onto one knob,
module or lane takes it off any other in the rig, so one switch never drives two things there by
accident.

## MIDI into your plugins

Your controller's MIDI also reaches every plugin in the rack that accepts MIDI, wherever it sits
in the chain, in a lane or not. That is what lets a wah or a whammy plugin follow an expression
pedal through its own MIDI learn, the way it would in a DAW. Nothing a plugin sends out goes
anywhere.

A module whose plugin takes MIDI has a **Receive MIDI** switch in its options menu. It is on by
default, and reads **Controllers reach** followed by the plugin's name.

Turn it off when a switch you use for something else would also mean something to that plugin.
Plectrify does not hold back the messages it reacts to: a control change learned onto one of the
card's knobs, or a program change that calls up a rig or a scene, still reaches every plugin that
takes MIDI. If the plugin responds to it too, the press acts twice. With the switch off the
plugin hears none of your MIDI, and the card reads **Kept from the plugin**. The setting is saved
with the rig.

## When presses are ignored

Most presses are dropped, on purpose, while:

- a rig is loading or the rack is rebuilding;
- a dialog or a confirmation is open;
- a MIDI learn is waiting for a press;
- [Auto standby](/docs/audio-setup) has put the rig to sleep.

The mute is the exception, as is closing the full-size tuner: both always work. And rig, scene
and song switching need **Perform** mode on top of all that.

## In a DAW

In the [plugin build](/docs/in-your-daw), the DAW owns the MIDI devices. **Settings → MIDI →
Controller** says **From your DAW**, and MIDI comes from the track's own MIDI routing: send your
controller to the track Plectrify is on, and everything on this page works as it does in the
app, plugins in the rack included.

The looper and the metronome are not part of the plugin, so their mappings are not either. Logic
Pro passes no MIDI to Plectrify, because it appears there as an ordinary audio effect: that is
what puts it in the Audio FX menu of a guitar track.
