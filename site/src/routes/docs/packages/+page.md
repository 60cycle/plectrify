---
title: Plugin packages
description: Install curated amps, cabs, effects and patch packs from inside the app, verified, unpacked and scanned for you.
---

Plectrify hosts _your_ plugins, but a host with nothing in it is not much use on the first
evening. The **Packages** panel offers a curated set (amp sims, cabinet impulse responses,
effects and patch packs) that install in one click.

## How an install works

1. You pick a package and press **Install**.
2. The app downloads it and **checks its SHA-256 against a signed manifest**. A payload that does
   not match the hash is discarded, not installed.
3. Plugins unpack into the managed plugin folder; content (impulse responses, captures, patch
   packs) unpacks into a plain data folder and is never loaded as code.
4. The plugin list is refreshed, so what you installed is ready to add to the rack immediately.

Nothing needs administrator rights, and apart from the **Starter bundle** on a fresh installation
(see below), nothing is installed that you did not ask for.

## Where things land

|             | Windows                            | macOS                              | Linux                         |
| ----------- | ---------------------------------- | ---------------------------------- | ----------------------------- |
| **Plugins** | `%PROGRAMDATA%\Plectrify\plugins`  | `~/Library/Audio/Plug-Ins/VST3`    | `~/.vst3`                     |
| **Content** | `%PROGRAMDATA%\Plectrify\<folder>` | `/Users/Shared/Plectrify/<folder>` | `/var/lib/Plectrify/<folder>` |

On macOS and Linux the plugin folder is the ordinary per-user VST3 folder that every host
searches, so an amp sim installed here shows up in your DAW too. On Windows it is a folder of
Plectrify's own; add it to your DAW's plugin folders if you want them there. Either way these are
real VST3s on your disk, not something locked inside this app, and content such as a cabinet IR
pack is plain files any plugin can load.

Uninstalling Plectrify leaves both folders alone. They are your plugins.

## Bundles, patches and updates

The panel reads like Settings: a short list of headings, each saying where it stands, and one
open at a time.

- A **bundle** is a hand-picked set installed with one **Install bundle** button. The
  **Starter bundle** (a few free pedals, each with a patch to start from) installs by itself on
  a fresh installation, so the rack has something in it on the first evening.
- **Updates** lists anything installed that has a newer version published.
- The rest is grouped by kind (amps, delays, reverbs and so on), one row per plugin.
- **More free plugins** links to projects Plectrify cannot install for you; each opens the
  maker's page in your browser.
- **Licences & removal** has each package's licence and project page, and **Install all** and
  **Remove all**.

A patch pack rides on the row of the plugin it was built for, marked **+ patches**: one click
installs both, and one removes both. A patch without its plugin is meaningless, so a pack is
never offered on its own while its plugin is in the catalogue.

Removing a plugin that a module in your rack is using asks first. The module keeps playing until
you load a rig again, and then shows as a missing module.

Neural Amp Modeler, the plugin that plays [TONE3000](/docs/tone3000) captures, is not in the
panel at all: it ships inside Plectrify.

## Per-platform availability

Not every package exists for every operating system. A package with no build for the machine you
are on is shown **greyed** and marked **Not available for this OS**, rather than hidden, so the
catalogue never quietly looks thinner on one OS than another, and you can tell the difference
between "not offered here" and "does not exist". A bundle installs what it can on your system and
skips the rest.

## Why the catalogue is signed

Installing a plugin means putting a binary somewhere the app will later load and execute inside
its own process. That makes the list of packages a security boundary, not a convenience: the
manifest that pins each download's hash is **cryptographically signed**, and Plectrify verifies
that signature before it acts on anything in it. The signing key is not in the app, not in the
source, and not on any build machine.

The practical consequence is that the catalogue can be updated (new plugins, new versions,
removed entries) without shipping a new version of Plectrify, and you still get the same
guarantee about what is being put on your disk.

## Licensing

Most packages are downloaded from the project that publishes them, leaving that project the
distributor. A few are re-hosted, either because the upstream release cannot simply be unzipped
into place or because no binary is published at all and it has to be built from source. Where
something is re-hosted, its licence permits it and the corresponding source is linked from the
entry.
