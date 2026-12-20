---
title: Appearance and backgrounds
description: The theme and the two zooms, how a module card gets its name, colour and picture, and what can sit behind the rack, from a still photo to an effect that moves with what you play.
---

None of this changes the sound. It is here because a rack you can read at a glance from two
metres away is a rack you make fewer mistakes with, and because a rig you enjoy looking at is one
you are more likely to pick up.

## Settings → Appearance

Open **Settings** in the sidebar and expand **Appearance**.

| Setting            | What it does                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| **Theme**          | **Dark** (the default) or **Light**.                                                                                   |
| **Rack zoom**      | Scales the rack (the module cards and the chain) from 50% to 200%, in 5% steps.                                        |
| **Interface zoom** | Scales everything around the rack (toolbar, sidebar and status bar) over the same 50% to 200% range.                   |
| **Rack pictures**  | **Per module**, **Show all** or **Hide all**: whether module cards show their picture. See _The card's picture_ below. |

The two zooms are separate on purpose. On a laptop on a music stand you might want big cards and
small chrome; on a large monitor, the other way round. Each one has **−** and **+** buttons with
the percentage between them; click the percentage to go straight back to 100%.

Module colours are stored once and drawn to suit whichever theme is on, so switching theme never
leaves you with a card you cannot read.

## A module card's look

A module is just a plugin in a slot until you give it an identity. Three things do that: its
title, its look, and its picture. All three are set in **Edit** mode (the **Perform** / **Edit**
switch in the toolbar), and all three are saved with the rig.

### Title

In Edit mode, click the module's title and type a new one. Press Enter to keep it, or Escape to
leave the title as it was. The card's **Module options** menu (the ⋮ button) still shows the name
of the plugin underneath, so a renamed module never hides what it is actually running; hovering a
renamed title in Perform mode shows it too.

### Look

Open **Module options** and choose **Look**. A page of pickers replaces the menu:

| Picker      | Choices                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------- |
| **Colour**  | Red, Orange, Amber, Green, Teal, Blue, Violet, Pink, **Custom colour**, or **No colour**.   |
| **Style**   | How strongly the colour is worn: **Subtle** (the default), **Bold** or **Outline**.         |
| **Icon**    | A small symbol beside the title (amp, cab, drive, delay, reverb and so on), or **No icon**. |
| **Texture** | **Metal**, **Tolex** or **Carbon** under the colour, or **No texture**.                     |

Hover over an option and the card wears it straight away, before you click, so you judge the
choice on the real card rather than on a small swatch. Picking one does not close the page:
setting a colour is usually the start of setting a style and an icon too. Press Escape or click
elsewhere when you are done.

A [patch](/docs/patches) remembers the card's title and look along with the knobs and the tone,
so loading it onto another module dresses that module the same way. A patch tile in the drawer
has its own **Look…** entry in its ⋯ menu, with the same pickers plus **Picture** (**Show** or
**Hide**). Patches that came with a package are read-only and do not offer it.

### The card's picture

A card can carry a picture across its top, under the title:

- On a [TONE3000](/docs/tone3000) module, the tone's own photo.
- Otherwise, the plugin's picture from the module drawer, if it has one. That picture belongs to
  the plugin, so every module hosting the same plugin shows it.

In **Module options**, the **Picture** row has a switch for whether this card shows its picture,
and an image button that opens the **Picture** page for the plugin's picture:

- **Capture from editor** opens the plugin's editor and takes a picture of it. Standalone only.
- **Choose image…** uses a file of your own instead.
- **Remove picture** takes it away.

**Settings → Appearance → Rack pictures** decides how much the per-card switch counts. On **Per
module**, each card does what its own switch says. **Show all** and **Hide all** override every
card at once without changing what each one chose, so going back to **Per module** brings those
choices back. While an override is on, the card's switch is greyed and its tooltip says why.

A picture is also something to hit. In Perform mode, clicking a card's picture turns the module
on or off, exactly like its power switch: it is the biggest target on the card, and the one you
hit without looking. In Edit mode it opens the plugin's editor instead, or, on a TONE3000 module,
the TONE3000 browser so you can swap the tone.

## The rack background

Behind the rack and the module drawer there can be nothing, a picture, one of your own images, or
a live effect that moves with your playing. It stays put while you scroll, zoom or resize the
rack.

Open **Settings** and expand **Background**. Closed, the heading shows the name of what is behind
the rack now, with a small preview.

### All rigs, or this one

The switch at the top chooses where your pick goes:

- **All rigs**: the background behind every rig that has no background of its own.
- **This rig** (or **This rack**, before the rack has been saved as a rig): a background saved with
  the rig you are playing, so loading that rig brings its look with it. Pick **Same as all rigs**
  to go back to following the global choice.

A rig's background is saved in the rig file, and it is part of your working session and of a
DAW project when Plectrify runs [as a plugin](/docs/in-your-daw). Changing [scenes](/docs/scenes-and-songs)
leaves it alone.

### Three kinds

The second switch picks which kind of background the grid below shows. **None** is always the
first tile.

| Tab          | What is in it                                                                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Live**     | Effects that react to the output: Scope, Equalizer, Silk, Halo, Ridges, Waterfall, Starfield and Lava.                                                                                           |
| **Pictures** | Stage lighting (Stage, Red light, Tungsten, Crossfire, Uplight, Spotlight), crowds (Red room, From the wings, Hands up, Before the show) and surfaces (Teak, Plank wall, Blue steel, Red brick). |
| **Yours**    | Your own images, and **Add image…** to add one.                                                                                                                                                  |

**Add image…** opens your system's file dialog; pick a PNG, JPEG or GIF. Plectrify keeps its own
copy, scaled down to a sensible size, so moving or deleting the original afterwards does no harm.
The small ✕ on one of your images removes it, after a **Remove** / **Keep** check. A rig that was
using a removed image falls back to no background.

Your own images are part of a [backup](/docs/backup); the built-in pictures and effects need no
backing up.

### Adjusting it

Under the tiles are the controls for how the background is drawn. They apply to whatever is
behind the rack, for every rig.

**Adjust**

- **Dim** darkens the background, up to 95%. The pictures are dark already, so it starts at 0%;
  turn it up for a bright image of your own that fights the cards.
- **Blur** softens it, up to 24 pixels, or **Off**.
- **Reset** puts Dim, Blur, Colorize and Filter back to their defaults.

**Colour**

- **Colorize** lays a single hue over the background. Its switch turns it on; the slider beside
  it, a colour wheel laid flat, picks the hue.
- **Filter** gives it a treatment: **CRT**, **Green screen**, **Amber screen**, **VHS**,
  **Pixel**, **Dither**, **Halftone**, **Duotone** or **Old film**, or **None**. The arrows beside
  the list step to the previous and next filter, which is the quickest way to compare them.

**Pulse**

A picture pulses with your playing by default: it sits a little darker at rest and brightens as
you play. Its switch turns it off, and three sliders shape it:

- **Depth**: how far it darkens at rest, and so how much it brightens.
- **Decay**: how long it takes to settle back after a hit, from 30 ms to 1000 ms.
- **Sensitivity**: how readily your playing sets it off.

Pulse has its own **Reset**. It applies to pictures only: a live effect already moves with the
music, so over one the pulse controls are greyed.

### Live effects and your CPU

A live effect is drawn from the output of your rig, so it needs the audio engine to measure that
output. Plectrify keeps the cost small and only pays it when there is something to see:

- The output is measured only while a live effect or a pulsing picture is on screen. With a
  still picture or no background, the audio side does no extra work at all.
- Effects are drawn at a fraction of the screen's resolution, and slow down when you stop
  playing.
- In [Auto Standby](/docs/audio-setup) the background stops moving and nothing is
  measured, as the **Live** tab says: _Moves with what you play. Rests in standby._ If your
  system is set to reduce motion, live effects show a still frame instead of moving.

In the light theme, live effects are drawn light on the page colour so they read like ink;
pictures keep their own light.
