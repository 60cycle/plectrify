---
title: Backing up your work
description: Save every rig, patch, song and setting to one file, put it back, carry it to another machine, or reset the app to a fresh start.
---

Everything you make in Plectrify — your rigs, your patches, the knobs you mapped, your songs
and setlists, your MIDI bindings — lives in one folder on this computer. **Backup** puts all of
it into a single file, kept in Plectrify's backups folder, which you can copy onto a USB stick,
into a cloud-synced folder, or onto a second machine.

Open **Settings** in the sidebar and look for the **Backup** card.

## Making a backup

Click **Back up now**. There is nothing to choose: the backup goes straight into the backups
folder and appears at the top of the **Backups** list in the card. Plectrify never deletes a
backup you made; remove old ones yourself in the folder when you no longer want them.

The folder button beside **Backups** opens the folder in your file manager. Each backup is an
ordinary `.plectrifybackup` file named for when it was made. It is a zip, so any unzipping tool
can show you what is inside.

## What is in it

| In the backup                                   | Not in the backup                     |
| ----------------------------------------------- | ------------------------------------- |
| Your saved rigs                                 | Plugins you installed from Packages   |
| Your patches, with their knob mappings and tone | Tones you downloaded from TONE3000    |
| Songs, setlists and MIDI bindings               | Loop recordings                       |
| Preferences — theme, zoom, standby, tuner       | This computer's audio device settings |
| Your own rack background images                 |                                       |

The right-hand column is deliberate rather than an oversight.

**Plugins and captures are not yours to carry in a file** — they belong to the people who made
them, and Plectrify downloads them again on the new machine. Install the same packages from the
Packages panel and sign in to TONE3000, and your restored rigs will find what they need.

**Audio settings stay with the computer.** Your interface, your buffer size and which jack the
guitar is in describe the hardware in front of you, not your playing. Restoring another
machine's audio settings would point Plectrify at a soundcard that is not there — so each
machine keeps its own, and a fresh install still gets to choose a good one for itself.

## Restoring

Open the **Backups** list, click the backup you want, and confirm with **Put back**. For a
backup file from somewhere else, such as another computer, use **Restore from file…** instead and
pick the file.

**A restore replaces everything.** Your current rigs and patches are not merged with the
backup's — they are replaced by them. That is what makes a restore predictable: afterwards the
machine holds exactly what the backup describes, with nothing left over from before.

Because there is no undoing that by hand, Plectrify saves a **safety copy** of what you have
now first. See _Safety copies_ below: if a restore turns out to be the wrong one,
put back the copy it took.

Plectrify reloads when the restore finishes. That is how the restored rigs and settings come
into view, and it takes a second or two.

## Safety copies

Every restore, and every **Reset Plectrify…** in the Reset card, first saves a copy of your
rigs, patches, songs and settings as they were. Safety copies are listed under **Backups** with
your own backups, marked **Before restore** or **Before reset**, and put back the same way. The
newest copy is the undo for whatever you did last. Putting a copy back is itself a restore, so
it saves a copy of what you have now first, and you can change your mind again.

The last 50 safety copies are kept; the oldest drops off when a 51st is taken. Your own
backups do not count towards that and are never removed.

## Starting afresh

**Reset Plectrify…**, at the bottom of **Settings**, puts the app back the way a fresh
installation finds it. It erases every rig, patch, song and setting, deletes the loop recordings,
forgets the audio setup and signs out of TONE3000, then restarts Plectrify, which greets you with
the first-run setup again. Installed plugins and downloaded captures stay.

Your rigs, patches, songs and settings are saved as a safety copy first, so a reset can be undone
by putting that copy back. Loop recordings and the audio setup are not in it.

A reset is refused while Plectrify is open as a plug-in in a DAW, since the plug-in uses the same
rigs and settings: close the DAW first.

## Moving to a new computer

1. On the old machine: **Back up now**, then open the backups folder with the folder button and
   copy the newest file somewhere both machines can reach.
2. On the new one: install Plectrify, then install the same packages from **Packages**, and
   sign in to **TONE3000** if you use it.
3. **Restore from file…** and pick that file.

Do the packages before the restore rather than after, and your rigs will have their plugins
waiting when they load.

A backup made on one system restores on any other — Windows, macOS or Linux. Rigs and patches carry over
whole; the one thing that does not is a patch's link to a downloaded capture or impulse
response, because those are stored in a different place on each system. Plectrify says so when
it notices, and picking the tone again from TONE3000 repairs it.

## If something goes wrong

**"That file is not a Plectrify backup."** The file picked was not one — check the extension is
`.plectrifybackup`.

**"That backup was written by a newer version of Plectrify."** Update Plectrify on this machine
and try again. Nothing was changed.

**"There is nothing to back up yet."** Save a rig or a patch first.

Nothing is deleted until Plectrify has read the backup and found it good, so a refused restore
leaves your work exactly where it was.
