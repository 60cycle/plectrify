---
title: Scenes, songs and setlists
description: Switch sounds inside a rig without a gap, give each song its rig and scene, and step through a set one press at a time.
---

## Three levels

A gig asks for sound changes at three sizes, and Plectrify has one tool for each:

|                | Scene                                  | Song                                   | Setlist                  |
| -------------- | -------------------------------------- | -------------------------------------- | ------------------------ |
| **What it is** | A snapshot of the knobs inside one rig | A name that recalls a rig and a scene  | An ordered list of songs |
| **Use it for** | Verse to chorus, rhythm to lead        | Getting to the right sound for a song  | Tonight's running order  |
| **Switching**  | Instant, no gap in the sound           | Loads the rig if it is a different one | Prev and Next walk it    |

## Perform and Edit

The switch at the left of the top toolbar puts the rack in one of two modes:

- **Perform** plays the rack without the editing controls. Click a module's header bar to turn
  it on or off; if a split has an exclusive lane switch, its lane buttons are there to pick from.
- **Edit** is for building: adding, removing, moving and mapping modules, the lane mixers, the
  module drawer, and the menus that rename and delete rigs and scenes.

The mode also decides how careful switching is. In **Edit**, loading a rig or changing scene while
there are unsaved changes asks first (**Discard & load**, **Discard & switch**), and so does the
**Discard** button. In **Perform** nothing asks: a switch happens the moment you press it and any
unsaved drift is let go, because a confirmation dialog in the middle of a song is worse than a
lost tweak.

Keyboard shortcuts and MIDI switching of rigs, scenes and songs work only in **Perform**, for
the same reason. Leaving **Edit** also closes a docked tool panel, so the rack gets the whole
width; open it again from the sidebar if you want it beside you.

## Scenes

A rig is the whole chain. A **scene** is a state of that chain: the same modules, set
differently. A clean scene and a lead scene in the same rig might differ by a drive pedal turned
on, the amp's gain up a little and the delay mix raised.

A scene captures, for every module in the rig:

- the value of each **mapped** knob and switch (not meters),
- whether the module is **bypassed**,
- each parallel lane's **gain, pan, mute and solo**,
- which lane an exclusive split has selected.

It does not capture the plugins' own complete state, a module's level trim, or a parameter you
have not mapped to a knob. That is what makes switching instant: applying a scene is a handful of
value changes, with no plugin reloaded and no gap in the sound. It is also the rule to remember
when building scenes: **if a scene should change something, map it to a knob first.** See
[knobs and patches](/docs/patches).

Scenes belong to the rig they were made in, and are saved inside it.

### The scene bar

The scenes of the loaded rig sit in the **Scene** group in the middle of the top toolbar, one
button per scene. Click one to switch to it; the button shows a spinner until the rack has
settled on the scene's values. Scenes that do not fit collapse behind the caret at the end,
**More scenes**.

In **Perform**, the number keys pick scenes by position: `1` for the first through `9` for the
ninth, and `0` for the tenth. Letters do the same for rigs: `A` for the first rig, `B` for the
second, and so on. The shortcuts are off while a dialog is open, while a rig is loading, and
while the rig is in standby.

### Saving, renaming and deleting

Switch to **Edit** and the caret at the end of the scene bar becomes **Manage scenes**:

- **Save current as…** captures the rack as it is now as a new scene, which becomes the active
  one. Leave the name empty to take the suggested **Scene 2**, **Scene 3** and so on. It is
  greyed out while the rack is empty.
- The pencil on a row renames that scene; the bin deletes it, after asking.
- Drag a row by its handle to reorder. The order is the order of the buttons on the bar and of
  the number keys, so put the scenes in the order you play them.

The menu shows each of the first ten scenes' number key beside its name.

### Changing a scene

Turn a knob after picking a scene and the scene's button gets a dot: the rack no longer matches
what the scene stores. The two buttons beside the scene bar act on it:

- **Save** (the disk) writes the changes into the scene. Because scenes live inside the rig, it
  saves the rig as well; its tooltip says exactly what it will save, for example _Save changes to
  scene "Lead" and rig "Friday"_.
- **Discard** (the cross) puts the scene back to how it was last saved.

Saving a new scene, renaming one or deleting one changes the rig too, so the rig's button shows
the same dot until you press **Save**.

### What happens to unsaved rig changes

Switching scenes is moving around inside a rig, not editing it. If the rig has changes you have
not saved, a scene switch does not quietly make them permanent, and does not throw them away
either: the scene's own values are applied over the top, and every other change, such as a
module you added or a knob you mapped, still reads as unsaved. **Save** keeps it and **Discard**
reverts it, exactly as before the switch.

When you add a module or map a new knob, every scene of the rig picks it up with its current
setting. Values a scene already stores are never overwritten by that: only a save into the scene
changes them.

Each rig remembers the scene you last used with it. Load the rig again, today or after a
restart, and it comes back on that scene.

## Songs

The **Songs** panel is in the tool sidebar on the right, with the looper and the metronome. A
**song** is a name that recalls up to two things:

- a **rig**, loaded if it is not the one already up,
- a **scene** of that rig, applied once the rig is in.

Either can be left as **Keep current**, and then the song leaves that part of your sound alone.
A song with no rig plays on whatever is loaded, which suits a set where one rig carries every
song and only the scene changes.

A song can also carry a short **note** for the stage, such as the key, a tuning or the count-in.
It shows under the song's name while it is playing.

### Your first song

With no songs yet, the panel offers one button: **Save current sound as a song**. Give it a name
and it is saved pointing at the rig and scene loaded right now. That is the usual way a song is
made: dial the sound in first, then name it.

### Editing the library

The panel has its own **Perform** and **Edit** switch in its title bar, separate from the
rack's. **Perform** shows the songs and nothing that changes them. **Edit** adds:

- **Add the current sound…** at the bottom of the list, for the next song.
- Drag handles to reorder.
- A pencil on each song, which opens its editor:
  - **Name**.
  - **Rig**: any saved rig, or **Keep current rig**. Changing the rig clears the scene, because a
    scene belongs to one rig.
  - **Scene**: one of that rig's scenes, or **Keep current scene**. The list can only be offered
    while the song's rig is the one loaded; otherwise the row reads _Load this song’s rig first_.
  - **Note**, up to 240 characters.
  - **Use what’s loaded now** points the song at the rig and scene that are up at the moment.
  - **Delete song** removes it from the library and from every setlist.

If a song's rig or scene has since been deleted, its label on the row turns to a warning.
Recalling the song still does the rest: a missing rig or scene is skipped rather than stopping
the song.

## Setlists

A **setlist** is a named running order of songs from the library. It holds only references, so a
song's rig, scene and note are edited in one place and every set that contains it follows.

The picker under the transport chooses what **Prev** and **Next** walk. **All songs** walks the
whole library in its own order, which is all you need if you call songs on the night. Pick a
setlist and the list below becomes that set, in its order.

### Building one

1. Open the picker and choose **New setlist…** at the bottom. Name it, and it is created empty
   and selected.
2. Switch the panel to **Edit**. Under the running order, **Add to this set** lists every song
   not yet in it, A to Z. Click a song to add it to the end. With more than six songs to choose
   from there is a filter box.
3. Drag the handles to put the songs in order. The cross on a row takes the song out of this set
   only; it stays in the library.

A song can be in a set once. **Add the current sound…** while a set is selected makes a new song
and puts it in that set as well.

The pencil beside the picker, in **Edit**, renames the set or deletes it. Deleting a setlist
loses only the running order; every song in it stays in the library.

### Playing a set

The card at the top of the panel says where you are: the position (_3 / 11_) with a bar for how
far through the set you are, the current song's name in large type, its note, and the name of
the next song. Before the first press it reads _Not started_.

**Next** goes to the following song and **Prev** to the one before; clicking any row goes
straight to that song. Going to a song loads its rig if it is different and then applies its
scene, with the buttons locked while the rig loads. As the set moves on, the list scrolls so the
current song stays at the top and the rest of the night is below it.

Prev and Next stop at the ends of the set rather than wrapping round, so an extra press of
**Next** during the encore does nothing instead of loading the opener. Pressing **Next** before
starting goes to the first song.

A song that loads a different rig replaces the rack without asking about unsaved changes, in
either mode. Save the rig before you start a set.

### The stage view

The **Maximize** button in the panel's title bar spreads the Songs panel across the whole
workspace, with everything sized to be read from standing distance. It is always in
**Perform**: the editing controls are gone, and so is the panel's mode switch. Close it with the
cross in the same place or with `Esc`.

The looper and metronome buttons on the sidebar swap the stage view to that tool rather than
closing it; the other sidebar buttons close it.

## With a MIDI controller

Scenes, rigs, **Prev**, **Next** and **Maximize** can all be mapped to a footswitch, so a set can
be played without touching the computer. Like the keyboard shortcuts, scene, rig and song
switching from MIDI only acts in **Perform**; **Maximize** works in either mode. To map the song
buttons, switch the Songs panel to **Edit** and use its learn switch. Everything else about
controllers is in [MIDI](/docs/midi).

## In a DAW

Scenes, songs and setlists work the same in the plugin. Your songs and setlists are part of
Plectrify's settings, shared between the app and the plugin, and they are included in a
[backup](/docs/backup).
