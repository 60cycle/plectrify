---
title: Knobs and patches
description: Put the four controls you actually play in front of you, hide the two hundred you do not, and save the result as something you can re-use.
---

## The problem with plugin UIs

A serious amp sim exposes a hundred parameters or more. Perhaps six of them are things you touch
between songs, and two are things you touch during one. The rest are setup: they matter once, and
then they are noise in front of you for the rest of the gig.

Plectrify's answer is that **a module starts empty**. Nothing is surfaced until you say so.

## Mapping a knob

Switch the toolbar to **Edit**, open the module's menu (the ⋯ on its card) and choose
**Controls**. The card unfolds into its control editor, with a **+** in each empty cell. Click
one, pick a parameter from the plugin (type to filter a long list), and it becomes a control on
the card. What kind of control follows from the parameter:

- **Knob**: a continuous value such as gain, tone or mix. A parameter with a few named positions
  snaps to them.
- **Switch**: a parameter the plugin reports as on/off, such as bright, boost, cab on/off.
- **Meter**: any mapped control can be turned into a read-only display instead, for something
  the plugin reports rather than something you set: gain reduction, output level, a tuner's
  cents (drawn from the centre outward).

While the editor is open, hover a control to point it at a different parameter, drag it to
another cell, or remove it. **Controls** again folds the card back up.

Then make it yours. Rename it: the plugin's `Param 47` can simply be **Grit**. Give the module
a title and an accent colour, so the amp is unmistakably the amp when you glance at the rack
mid-song.

Mapped knobs and the plugin's own editor stay in sync in both directions. Turn a dial in the
plugin's window and your mapped knob follows it, because the app polls the plugin's parameters
continuously rather than assuming it is the only one changing them.

## Patches

Once a layout is good, save it as a **patch**. A patch holds:

1. Its **name**.
2. The **plugin it was built for**.
3. The **knob mapping**: which parameters, as which control type, under which labels.
4. The **module's look**: its title, colour, style, icon, texture and whether it shows its
   picture, because those are half of what makes a module recognisable.
5. The **plugin's own full tone**, captured as that plugin's state.

Apply a patch to any module hosting the same plugin and you get all of it back: the layout _and_
the sound.

A patch saved without a tone (some are shipped that way deliberately) applies its mapping alone
and leaves whatever tone the module already had. That is genuinely useful: one good mapping for
your favourite amp sim, re-usable across a dozen different sounds.

## Finding patches in the drawer

The module drawer has tabs for **TONE3000**, **Patches** and **Plugins**, and a **Favourites** tab
as soon as you have starred anything, beside its search. Their headings sort themselves: TONE3000
tones by the kind of gear, your own patches, each installed pack by name, and plugins by maker. The
first card on the TONE3000 tab opens TONE3000. A search looks in the open tab, and the other tabs show how many
matches they have. **Rescan** and the list of skipped plugins sit beside the Plugins tab. The view
menu at the right end of the drawer's top row holds the rest: card size (S, M, L, XL; S is one
line per card), the order of Favourites, which plugin types to show, **Show tag filters** and
**Edit tags…**.

What you add on top is **tags**. Choose **Tags…** from a card's ⋯ menu (or right-click the card),
and a small menu opens on it: tick the tags it should carry, or type to find one and press Enter.
A name no tag has yet becomes a new tag. A card can carry any number, and the menu stays open until
you click away or press Esc. On the Plugins tab, the company that makes a plugin is a tag too,
with nothing to set up.

The star on a card puts it in **Favourites**, one list across patches and plugins. Order it
**A–Z**, by when you starred it (**Recent**), or **Custom**, where you drag the cards into the
order you want.

Turn on **Show tag filters** and a row under the tabs shows the open tab's tags as chips with a
count each, and clicking a card opens its tag menu directly. Click a chip to show only what
carries it, and Ctrl-click (⌘-click on a Mac) more to show what carries any of them. Patches and
plugins keep separate tags (TONE3000 tones are patches, so they share the patch tags), and each tab remembers its own chosen chips. While a chip or a search
is active, the tab is one alphabetical grid without headings, and the right end of the row says
how many of its cards are showing, with **Clear filters** to see them all again. **Edit tags…**
renames or deletes a tag on every card at once.

A category you gave a patch before tags existed is its first tag, so nothing you filed is lost.

## Installed patch packs

Some patches arrive with the app rather than from you. They install through the
[Packages panel](/docs/packages), and they may carry their own assets, a capture or an impulse
response, that the plugin loads.

Shipped patches are **read only**. They show a **Pack** badge, and they cannot be renamed,
edited or deleted. Making an editable version is the ordinary path and takes one step: load the
patch, then save the module under a new name. What you get is a fresh capture of the live module,
which is what you want: it includes anything you changed after loading.

## Tones downloaded from TONE3000

A capture taken from [TONE3000](/docs/tone3000) is saved as an ordinary patch too: same list, same
menu, recalled by a rig the same way. It arrives with its knobs already mapped and with its
creator's name and licence attached. See [Tones from TONE3000](/docs/tone3000).

## Why a patch is not a preset

A plugin's own preset is that plugin's tone, in that plugin's format, and it says nothing about
how you want to _play_ the thing. A patch is the tone **plus the interface you built for it**.
That is why applying one changes the module card in front of you, not just the sound coming out
of it.

> Patches were called presets in earlier versions. Anything you saved under the old name is
> migrated automatically the first time you launch a version that uses the new one: nothing to
> do and nothing lost.
