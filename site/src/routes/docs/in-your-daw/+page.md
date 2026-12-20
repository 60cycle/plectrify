---
title: Plectrify in your DAW
description: The same rig as a plug-in on a track in your DAW: where it is installed, what it shares with the standalone app, what it leaves to the DAW, and what to know before you scan plugins from inside it.
---

Plectrify is also a plug-in. Put it on a guitar track and you get the same rack, the same
drawer and the same knobs as the standalone app, with the DAW in charge of the audio
interface, the recording and the tempo. It is one engine built twice, so a rig behaves the
same in both.

## Where it is installed

The installer puts the plug-in in the folder every DAW already searches, so a rescan in your
DAW is all it takes to find it.

| System  | Format     | Folder                               |
| ------- | ---------- | ------------------------------------ |
| Windows | VST3       | `C:\Program Files\Common Files\VST3` |
| macOS   | VST3       | `/Library/Audio/Plug-Ins/VST3`       |
| macOS   | Audio Unit | `/Library/Audio/Plug-Ins/Components` |
| Linux   | VST3       | `/usr/lib/vst3`                      |

On Windows the plug-in is an option in the installer, **Install the Plectrify VST3 plug-in
(run the same rig inside your DAW)**, checked by default. On macOS and Linux it is always
installed alongside the app. The Audio Unit exists for Logic and GarageBand, which load no
other format; every other Mac DAW takes the VST3. There is no Audio Unit on Windows or Linux.

The plug-in is listed as **Plectrify** by **60 Cycle**, as an effect. It updates with the
app: installing a new version replaces both.

## Putting it on a track

Insert Plectrify as an effect on a mono or a stereo audio track. Its output is always stereo,
because lanes can be panned and a reverb has two sides.

Plectrify takes the guitar from the track's **first channel**. On a mono track that is the only
one. On a stereo track it is the left one, so record or monitor your DI there; the right
channel is ignored. Like the standalone, it then sends that one signal to both sides of the
rack, since a guitar is mono. Which interface input reaches the track is the DAW's business, so
there is no input to choose in Plectrify.

On a Mac the Audio Unit registers as a plain effect, so in Logic it appears in the **Audio FX**
menu of an audio track, where a guitar rig belongs.

Closing Plectrify's window does not stop it. The rig keeps playing on the track, and opening the
window again shows it as you left it.

## What it shares with the standalone

The plug-in and the app read and write the same Plectrify folder on your computer, so most of
what you make in one is there in the other:

- **Rigs** you saved, in either.
- **Patches**, including the ones that came with packages.
- **Plugins and content installed from [Packages](/docs/packages)**, and the list of plugins
  the last scan found.
- Your **[TONE3000](/docs/tone3000)** account and the tones you downloaded. Sign in once, in
  either.
- Songs, setlists, MIDI bindings, tags, favourites, hidden plugins and preferences such as the
  theme and zoom.

Save a rig in the app at home, and the same rig is waiting in the drawer when you open the
project in the studio on that machine.

## What lives in the project

What is _on the rack_ is different. The standalone keeps its working rack in a file of its own
and brings it back at the next launch. The plug-in does not use that file: each Plectrify on a
track keeps its rack inside the **DAW project**, and the project saves it whenever you save
the project.

That rack includes every module with its plugin's complete state, the split lanes, the knob
mappings, names and colours, and also the settings that belong to the track rather than to the
computer: input and output gain, the noise gate, the tuner switch, and the size of the
plug-in's window.

That is why the two never step on each other. Opening the app does not change a project, a
project does not change what the app restores, and a project carried to another machine takes
its racks with it. A fresh Plectrify on a new track starts with an empty rack; load a saved
rig into it from the drawer like you would in the app.

The plugins that rack uses do not travel inside the project, only their settings. The machine
that opens it needs the same plugins installed.

## What the DAW does instead

A few parts of the standalone are left out of the plug-in, because the DAW already does them
and two of each would fight:

| Not in the plug-in                         | Why                                                                                                                              |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Audio device settings and the setup wizard | The DAW owns the audio interface. There is no **Audio** section in Settings.                                                     |
| The MIDI device list                       | MIDI comes from the track. The **Controller** section says **From your DAW**.                                                    |
| The **Metronome**                          | The DAW has a click locked to the project tempo. Plectrify's would drift against it.                                             |
| The **Looper**                             | The DAW records to the timeline, which is where you want the take.                                                               |
| **Auto Standby**                           | Pausing and freezing tracks is the DAW's job.                                                                                    |
| The output limiter and its **LIMIT** pill  | Whatever comes after Plectrify on the track is up to you, and a hidden limiter is not.                                           |
| **Backup** and **Reset**                   | They act on everything Plectrify keeps on this computer, under every other instance in the session at once. Use them in the app. |
| **Install update**                         | Installing quits the program, and here the program is your DAW. The update notice offers **Download** instead.                   |
| Taking every plugin's picture in one run   | It opens editors one after another, and a plugin whose editor crashes takes the DAW with it.                                     |

The metronome and the looper are not just hidden: they are taken out of the plug-in's signal
path, so they cost nothing on a track. The tuner, the noise gate, auto level, the **MUTE** pill
and everything on the rack are all there.

You can still take a single plugin's picture by opening its editor, and choose or remove a
picture from the drawer.

## Tempo and offline bounces

The plugins in your rig see the DAW's transport, so a tempo-synced delay follows the project
tempo. When the DAW bounces or freezes a track faster than real time, Plectrify passes that on,
so the plugins in the rig know they are rendering rather than playing live.

## Latency

Some plugins delay the signal, an amp sim with oversampling or a look-ahead compressor for
example. Plectrify adds up the delay of its whole chain and reports it to the DAW, and reports
it again whenever it changes: a module added or removed, a plugin switching its oversampling on.
The DAW's delay compensation then keeps the track lined up with everything else.

That compensation applies to playback. While you monitor live through the track, a plugin that
delays the signal is still a delay you hear, exactly as it would be in the standalone.

## MIDI

MIDI reaches Plectrify from the track, through whatever routing your DAW uses for MIDI into an
effect. From there it works as in the standalone: it is passed on to each plugin in the rack
that takes MIDI, and the bindings you learned (rig and scene changes, knobs, the tuner) respond
to it.

**In Logic, the Audio Unit receives no MIDI.** Logic only passes MIDI to a plug-in it files as
a "MIDI-controlled effect", and those do not appear in an audio track's **Audio FX** menu.
Plectrify chose to be found where a guitar rig belongs, so MIDI learn and pedal switching are
not available there. In a DAW that loads the VST3, MIDI works.

## Resizing the window

Drag the **bottom-right corner** of Plectrify's window to resize it. The right and bottom edges
also respond, a few pixels wide. Many DAWs give a plug-in window only a hairline border, and
none gives an Audio Unit any resizable border at all, so Plectrify draws its own grip. The
size is saved with the project.

## Scanning plugins from inside a DAW

The standalone scans plugins in a separate helper program, so a plugin that crashes while
being scanned costs a line in the skipped list and nothing more. **Inside a DAW there is no
such helper: the scan runs in the DAW itself**, and a plugin that crashes while it is loaded
for the scan can take the DAW and the open project down with it. That applies to everything
that scans: **Rescan**, adding a folder under **Plugin folders**, and installing from
**Packages**.

Two things keep this from mattering much:

- **Scan in the app.** The list of plugins is shared, so a scan run in the standalone is the
  list the plug-in sees. A Plectrify added to a track after the scan has finished picks it
  up.
- **A crash is remembered.** If a scan does bring the DAW down, the plugin it was loading is
  skipped by the next scan, in the plug-in or in the app.

Either way, save the project before scanning from inside it.

## Several instances

Put Plectrify on as many tracks as you like. Each instance has its own rack, its own window and
its own saved state in the project; a rig loaded on one track does nothing to the others. They
all draw on the same saved rigs, patches and installed packages. Each one runs its own copy of
every plugin in its rack, so the cost in processing power and memory is that of the plugins,
once per track.

While a DAW has Plectrify loaded, the standalone app holds off on the two things that would pull
the floor out from under it. **Reset Plectrify…** and **Install update** both stop with a
message that a Plectrify plugin is open in another app; close the DAW and try again.
