# AGENTS.md — `packaging/`

Guidance for AI coding agents working on the plugin catalogue — how the app
consumes it, the installed-patch format, where packages land on each OS — and on
the catalogue's tooling. The root [AGENTS.md](../AGENTS.md) keeps a short
summary of the catalogue and the two rules that hold wherever it is touched (the
manifest is a trust root; who distributes what is a licensing question).
[README.md](README.md) is the short human runbook — the commands to run for a
version bump or a publish. What follows here is the reasoning: read it before
changing the catalogue's shape, the installer or the tooling.

## The catalogue in the app

**One plugin is shipped rather than offered.** Neural Amp Modeler lives in
`packaging/bundled-plugins.json`, not in the catalogue: both release scripts
download the pinned archive, check its SHA-256 and stage the `.vst3` into the
installation — `{app}\plugins` on Windows, `Contents/Resources/plugins` inside
the mac bundle (inside the signature seal, and signed itself before the app is).
`PluginManager::getBundledPluginDirectory()` is always on the scan path, and
`scanBundledPluginsIfNeeded` scans **that directory alone** at startup when what
is in it is not in the cache yet — scanning is user-triggered everywhere else
because it loads code the user chose to install, but this binary is ours, in our
folder, put there by our installer, and an app that assumes it is present cannot
also ask the user to press Rescan first. The dev loop stages the same pinned
archive into `third_party/plugins` (`pnpm app`), because a Debug tree has no
installation to stage from and there is no longer a panel to install it from. It is
bundled because every TONE3000 tone is a capture that loads into it, and a
browser for a catalogue of captures with nothing to play them in is half a
feature; a plugin the app *assumes* is present has no business being one the
user might not have installed. It is therefore never listed by the Packages
panel, cannot be uninstalled from inside the app, and goes when the app goes
(unlike catalogue plugins, which are the user's). A machine that installed it
from the panel under an older version has its copy retired once at startup
(`CatalogueInstaller::retirePackageAsync`, guarded on the bundled copy actually
existing) so the plugin list does not show it twice. Bundling makes Plectrify the
distributor, so its MIT notice and source pointer are in
`THIRD_PARTY_NOTICES.md` and in both SOURCE_OFFER texts. Updating it is a
rebuild with `build-plugin`, an upload, and a new version/url/sha256 in that
file — the catalogue is not involved.

**A fresh installation installs the starter bundle by itself**, once, without
being asked. An app whose rack accepts anything and whose drawer offers nothing
is not a product on the first launch, and the bundle is already the answer the
Packages panel gives — so the page gives it unprompted rather than making the
first act of playing guitar a shopping trip. The rule is one pure function
(`ui/src/lib/engine/starterBundle.ts`, tested), and the engine — not a panel —
asks it when a catalogue push arrives: the panel may never be opened, and this
is the one install nobody clicked.

Three details carry it. It is **attempted once, not until it succeeds**:
`AppSettings.starterInstallAttempted` is written *before* the run, so a failed
or half-finished download leaves the user with the panel's own Install bundle
button rather than a fetch that re-arms on every launch. It **settles without
installing** when any package is already installed, because that machine is not
new whatever settings.json says — and `normalizeAppSettings` reads a stored
settings object with no such field as *already attempted*, since a settings file
existing at all means the app has been used here; only its absence (where
normalize is never reached and the defaults stand) is a first run. And the
decision **waits for the stored settings** (`appSettingsLoaded`), because the
defaults claim the install has not happened. Members this platform is not
offered are dropped rather than queued — a bundle is one list of ids on every OS
(see `packaging/catalogue.json`), and macOS is offered two of the five. The
empty rack says what is happening for the minutes it takes
(`subscribeStarterInstall` → `Rack.svelte`); per-package progress stays where it
already lived, in the Packages panel.

**That one run ends with a full scan**, not the narrow one every other install
gets: the page sets `rescanAll` on the `installPackages` event and
`MainComponent::requestFullRescan` walks the whole search path. It is the same
first-run reasoning — a machine that has never been scanned knows about no VST3
anywhere, so the plugins the user already had in their own folders are found in
the same step as the ones just downloaded, instead of waiting for them to press
Rescan. The narrow scan's argument (one folder of ours, fast enough that the
drawer catches up) still holds everywhere else and is unchanged. The full walk
runs even when the download failed — the folders are worth reading whatever the
network did — and is queued behind a scan already in flight exactly as
`scanManagedPlugins` is, taking precedence over a pending narrow one since it
covers that directory too.

**A package run scans the managed directory alone**, never the whole search
path. `MainComponent::scanManagedPlugins` is what an install, an uninstall and
the retirement above all call: `PluginManager::getManagedPluginDirectory()` is
the only folder any of them can have written to, and one folder of ours scans
fast enough that the drawer catches up while the user is still looking at the
row they clicked. A full `scanForPlugins()` walks every VST3 folder on the
machine, instantiating each plugin in this process, and takes long enough that
the drawer once had to be covered with a "rescan to bring this list up to date"
pane while it ran — a pane over a list that the scan's own progress push had
already corrected. Removals are served just as well: every scan begins by
pruning known-list entries whose file is gone, wherever it lived, so the narrow
path costs nothing there either. The full scan stays for what it is for — the
user pressing Rescan, and retrying a blacklisted plugin. When the run lands,
the panel asks the drawer to scroll to what arrived and pulse it
(`revealPackageInDrawer`); the drawer waits out the scan rather than its usual
budget, since the thing named is not in the list until it ends.

The plugin packages the **Packages** panel offers are not compiled in: the app
fetches a signed JSON catalogue from Cloudflare R2 at runtime, so adding,
updating or removing a plugin — and its licence notices — needs no new Plectrify
release. `packaging/catalogue.json` is the single authoring source; Debug
builds read it straight from the source tree (`PLECTRIFY_CATALOGUE_FILE`), so
the dev loop is "edit the JSON, restart".

Everything downloadable is one `packages` list — VST3s and cabinet IRs alike —
and each entry carries two fields that look similar and must never be conflated:

- **`kind`** (`plugin` | `content`) is a *trust* decision. A `plugin` is unzipped
  into the VST3 load path and executed inside Plectrify's process; `content`
  unpacks into a plain data folder (`installDir`) and is never loaded as code.
  It is explicit and validated on both sides, never inferred from a category or
  from which other fields happen to be present — the catalogue arrives over the
  network, so anything that could move a payload into the load path is part of
  the trust root. `CatalogueInstaller` is the only place it is acted on.
- **`category`** is where the Packages panel files the entry, grouped by in
  first-appearance order and printed verbatim. Purely cosmetic. Name these for
  what a guitarist is after ("Amps", "Cabs & IRs", "Effects"), never for how the
  thing is packaged — `validate` rejects a category of "Plugins" or "Content"
  precisely because that invites the two fields to be read as one.

A category is either one heading (`"Effects"`) or a **path** of them
(`["Effects", "Reverb"]`), outermost first, which renders the last segment as a
subsection of the ones before it. Both forms are accepted everywhere, so a
section only grows a path once it needs dividing — Effects has, Amps has not.
An entry that spans every subsection stays on the parent
(the multi-effect racks sit under a bare `"Effects"`). The panel is an
accordion, one heading per *second-level* section ("Delay", "Reverb"), with a
top-level section's own rows as a heading of their own after its subsections,
and anything deeper folded into its second-level heading (`packageSections.ts`).
Nesting is display and nothing else: the same cosmetic field,
refused the same names at every depth, and no more able to move a payload than
before. It is also why this did **not** bump `schemaVersion` — a build too old
to read a path files those rows under "More downloads" and installs them
correctly, where a bump would leave it with no catalogue at all.

The same `category` field appears on `links`, and both lists are grouped by the
one `groupByCategory` in `catalogue.ts` — which builds the tree, creating a
parent node for a heading no entry sits directly under. So adding a section, at
any depth, is a category in the JSON and a publish — never a UI change.

**`tags`** is the second cosmetic field: what the thing *is*, not where it is
filed — a multi-effect rack is a distortion and a delay and a reverb, and it
still sits in one section. The panel drew tags as filter chips until it became
the accordion above; nothing on screen reads them now. They stay in the format,
on packages and links alike, because a build that uses them again then needs no
schema change. Always an array, refused the same `Plugins`/`Content` names, and
just as unable to move a payload.

A patch pack — `kind: "content"` with a `dependsOn` naming a package in the
catalogue — is folded into that package's row in the panel ("+ patches"): the
row installs and removes both. Its own `category` is therefore never shown;
give it the plugin's anyway, for older builds.

**Per-platform assets.** Every payload lives in `assets`, keyed by platform
slug, and **no platform is the default**:

```json
"assets": {
  "macos-arm64": { "url": "…", "sha256": "…", "downloadBytes": 123, "include": ["…"] },
  "windows-x64": { "url": "…", "sha256": "…", "downloadBytes": 456 }
}
```

Keys are written alphabetically so the file cannot be read as "Windows, plus
some others". The slugs are `linux-x64`, `macos-arm64` and `windows-x64`
(`ASSET_PLATFORMS`). A `linux-x64` asset is either pinned from an upstream
zip that unzips to a `.vst3`, or — when upstream ships a tarball, as Surge XT
and Dragonfly do — re-hosted by `host-plugin`'s Linux half; `build-plugin` has
no Linux route yet, so a project that publishes Linux only as source is not
offered there. A patch pack
whose patches bake no path (QDelay, Lupex Chorus, Dragonfly) carries a
`.linux-x64` folder identical to its Windows one; one that does bake a path
must be authored against `/var/lib/Plectrify`. At least one is required — a package offered nowhere is not a
package — and a platform with no entry is not offered it: the row renders
greyed with install disabled, visible rather than hidden, so the catalogue never
looks quietly thinner per OS. Selection is one map lookup of
`catalogueRuntimePlatform` (`CataloguePackage::assetFor`, acted on only in
`CatalogueInstaller`). An asset's `include` may be omitted to inherit the
package's, which is the usual case: `**/*.vst3/**` is layout-neutral, and
keeping one copy on the package is what stops two from drifting. Each entry
pins a hash that authorises code onto some platform's disk, so `validate`
applies the same rules to all of them and `--verify-assets` re-downloads them
all. One `version` covers every platform's payload, so a package's assets must
come from the same upstream release; `validate` also refuses a package offered
on a platform its `dependsOn` is not, which would queue an install that cannot
succeed.

This **is** `schemaVersion` 4. Windows used to live in flat
`assetUrl`/`sha256`/`downloadBytes` fields with `assets` holding only the other
platforms, and the asymmetry propagated: two code paths in every script that
touched a payload, a `validate` rule refusing `windows-x64` as a "second source
of truth", and a per-OS question that could only be asked one way round. Unlike
`category` gaining its array form, an older build cannot read the new shape and
get a slightly worse answer — it finds no `assetUrl` at all — so this bump is a
real one: builds predating it reject the catalogue outright and keep their
cached copy until updated. `Catalogue.cpp` says so by name rather than failing a
field at a time.

## Pictures

A plugin package may carry **`pictures`**: one capture per plugin it installs,
each `{ plugin, url, sha256, width, height }`, the row's own first. They do two
things. The Packages panel shows the first one on the row, so a plugin can be
recognised before it is installed. And once a scan knows a plugin by that name,
the engine gives the drawer the picture, so it has a face before its editor has
ever been opened (`PlectrifyEngine::seedCataloguePictures`).

**Cosmetic, and read as such.** Like `category` and `tags`, a malformed
picture is dropped and the catalogue stands (`parseCataloguePictures`). The
field did not bump `schemaVersion`: an older build ignores it and offers every
package as before. It still pins a SHA-256, because the bytes come over the
network and are decoded in this process. `CataloguePictureCache` keeps only a
JPEG that matches its pin and fits `maxSide`/`maxBytes`, as
`<dataRoot>/catalogue-pictures/<sha256>.jpg`. The web view serves those names
alone. The cache is synced after every catalogue refresh and pruned to what the
catalogue names. It is a cache, so backups leave it out and a reset keeps it.

**The drawer is given a picture once per plugin, ever.** `seeded.list` in
`plugin-thumbnails/` records each plugin that was given one. A plugin that
already has a picture of the user's own counts as given, so the user's own
picture is never replaced, and removing it means no picture at all, not ours. A
reset removes that folder, list included, which is what lets a fresh
installation be seeded again. Matching is by name, VST3 only, like every drawer
picture: the same plugin installed some other way gets the same face.

**Sources live in the repo**, `packaging/pictures/<packageId>/<plugin>.jpg`.
The file name is the plugin's name as a scan reports it, unescaped, because
that is what the drawer matches. A name no OS can store as a file is refused
rather than mangled into a picture nobody's drawer would match.
`import-pictures` copies captures from the data root: the install markers say
which files each package wrote, and `known_plugins.xml` says which plugin each
file holds. `host-pictures` publishes what is in the folder, under
`plugins/v1/pictures/<packageId>/<sha256>.jpg`. Objects are immutable and named
by their hash, so a retake is a new object, and a catalogue still naming the old
one keeps working. Whether to upload is asked of the public URL, not of the
catalogue, so `--no-upload` (pin only) is caught up by the next real run. A
Debug build reads this folder by hash before the network
(`PLECTRIFY_PICTURES_SOURCE_DIR`), so a pinned picture shows before it is
uploaded. `validate` holds each url to the one its hash names, and
`--verify-assets` re-hashes the pictures with everything else.

These are screenshots of other people's plugin interfaces, shown beside their
name and project link to say what the row installs. Capture the plugin as it
opens, at its defaults, with nothing of ours drawn over it.

## Installed patches

An installed patch is an ordinary `kind: "content"` package with
`installDir: "patches"`. Unlike IRs and captures — which are inert files some
plugin opens — patches are Plectrify's own format, so the app has to read them:

- **A read-only second root.** `readFile`/`listFiles` take an optional
  `root: "shared"` resolved by `PlectrifyEngine::resolveSharedFile` against
  `%PROGRAMDATA%/Plectrify/patches` alone. `writeFile` and `deleteFile` have no
  `root` parameter at all, so the page still cannot write outside `%APPDATA%`;
  scoping to `patches/` rather than the package root also keeps a read-only
  lister out of `plugins/`.
- **One patch is one folder**, named for its package id: `<id>/patch.json`
  beside an `assets/` folder. Every patch shares the one `patches/` directory,
  so that name is what keeps two apart — and package ids are unique across the
  catalogue by construction, so nothing has to invent a namespace. `listFiles`
  reports subdirectories separately from files (`dirs`), which is how
  `readPatchDir` finds them; the shared root *is* the patches folder, so its
  paths have no `patches/` part, and `patchPath` takes the root for exactly
  that reason.
- **A patch carries its own assets** — the capture or impulse response it
  loads — and this is the one reason installed patches are folders while the
  user's own stay single files. A plugin's state is opaque to Plectrify and bakes
  in the *absolute path* of whatever it loaded, which we can neither find nor
  rewrite. The only way a patch can be self-contained is for that path to be
  identical on every machine, which is exactly what a fixed
  `%PROGRAMDATA%/Plectrify/patches/<id>/assets/` (Windows) resp.
  `/Users/Shared/Plectrify/patches/<id>/assets/` (macOS) gives. It follows that
  authoring one means pointing the plugin at the *installed* copy and saving
  from there — there is no in-app "bundle this file", because saving cannot
  make a path machine-independent after the fact. It follows too that **those
  directory names are part of the format**: renaming either invalidates the
  state of every pack ever shipped for that OS, each of which must then be
  re-authored against the new path and republished. The preset→patch rename got
  away with a scripted byte substitution in the one existing pack only because
  the two words are the same length, so no length prefix inside the plugin's
  chunk moved. Do not count on that twice. And because the two roots differ,
  **a patch pack is inherently per-OS**: each platform is a source folder of
  its own, `packaging/content/<id>.windows-x64/` and `<id>.macos-arm64/`,
  separately authored against that platform's root and built into that
  platform's `assets` entry. Neither is the original — `host` refuses a patch
  in a bare `content/<id>/` folder rather than guessing which root it was
  saved against — and a patch package with no folder for a platform is simply
  not offered there. Content that bakes no paths (loose captures, IRs) is the
  OS-neutral shape, `content/<id>/`, whose one archive every platform's entry
  points at.
- **`preserveStructure: true` is what keeps the folder.** Content otherwise
  unpacks flat (`CatalogueInstaller`), which suits an IR browser but would tear
  a patch apart from its assets. It decides layout, never trust: the payload
  still lands under `installDir`, is still never loaded as code, and every
  archive entry still passes `isSafeArchiveEntryName`.
- **Shipped patches never enter the user's directory.** They are held in a
  separate field and merged only at the read boundary (`mergePatches`), because
  every mutating path works off the user's list alone. They carry `readOnly`,
  cannot be renamed, updated or deleted, and their rows offer nothing but the
  **Pack** badge. Making an editable one is the ordinary path — load the patch
  and save the module under a new name — so there is no separate duplicate
  action, and the copy is a fresh capture of the live module rather than a
  transcription of the shipped document.
- **A patch names the plugin it needs**, via `dependsOn` on its own entry —
  one package id, not a list — and never the other way round. Only that
  direction is true: a patch is a knob mapping plus one plugin's saved state,
  so it is meaningless without that plugin, while the plugin is complete with no
  patches at all. It follows that installing the patch installs the plugin
  first (`resolveInstallOrder`, expanded by `CatalogueInstaller` so every caller
  gets the same answer), installing the plugin brings no patches, and adding,
  revising or dropping a patch never touches the plugin's entry, its pin, its
  hash or its provenance. The id must name a package in the same catalogue, may
  not be the package's own, and may not complete a cycle — the app rejects the
  first two and terminates on the third, `validate` refuses to publish any of
  them. It must also reach every platform the package that needs it does, or the
  row advertises as installable somewhere its own dependency is not and the
  install fails by construction: `validate` refuses that catalogue, and a build
  handed one anyway greys the row exactly as a missing payload of its own would
  (`CatalogueInstaller::Item::available` spans the chain, not just the package).
  Nothing further is restricted, because the edge can only pull in a
  package the catalogue already offers on a row of its own, with its own `kind`,
  hash and destination: a dependency decides what is installed, never what any
  of it *is*.
- **Name the package for what it delivers, not for what it contains.**
  `amalgam-jtm45` / "JTM45", never `amalgam-patches`: a guitarist installs an
  amp, and the panel prints these verbatim. Same reasoning as `category`.

Build one with `pnpm --dir packaging host`, which is the single script for
**every** pack Plectrify's own author made — patches, NAM captures, and whatever
comes next. It is only ever for our own content: it checks each `.nam`'s
`modeled_by` against the one `AUTHOR` constant it carries — a name that must
never vary is not a flag — because TONE3000's terms forbid redistributing
tones obtained there and the large GPL-labelled `.nam` collection relicenses
other people's captures wholesale. `host-content` and `host-plugin` remain
separate — they mirror a third party's files from a pinned upstream URL, which
is a different licensing question and a different set of gates.

Sources live in **`packaging/content/<packageId>/`**, checked into the repo, and
the whole folder ships. These packages have no upstream to mirror, so the repo
is where they live: a rebuild is then reproducible on any machine, and what is
published is under the same review as the catalogue entry pinning its hash.
Never build one out of `%APPDATA%`.

**A Debug build reads those sources before the installed pack**, the same dev
loop `PLECTRIFY_CATALOGUE_FILE` gives the catalogue: edit
`packaging/content/<id>.<platform>/patch.json`, restart, and the pack is what
the repo says it is — no `host`, no publish, no install. The override is keyed by the
folder a patch occupies in `patches/` and applies file by file
(`PlectrifyEngine::sharedPatchSources`), so it reads both shapes `host` ships —
the wrapped single patch and a pack of several, whose subfolders install under
their own names. It **shadows installed packs and never adds one**: the drawer
lists only what is installed, since a pack without its package has no plugin to
load (issue #43). So a new pack, or a new patch in an installed pack, shows up
here after one `host` and one install from the Packages panel — no publish,
since a Debug build reads the repo's catalogue. Only this platform's folder is read; the OS-neutral `content/<id>/` shape
counts only if it holds a `patch.json`.

**And a Debug build can write those sources back.** A pack patch loaded on a
module offers *Update pack source "…"* in the patch menu wherever the repo has
the folder it was built from, which re-captures the live mapping and tone into
`packaging/content/<id>.<platform>/…/patch.json` — so authoring is arrange the
knobs, click, `host`, rather than a hand-copy out of `%APPDATA%`. It is the one
write in the app that leaves the per-user sandbox, and it is scoped hard: the
target is always the *repo* folder, never the installed copy under the shared
content root, so nothing can edit somebody's installation. A shipped build has
no such path at all — `resolveWritableFile` answers a `"shared"` write with a
refusal rather than falling back to `%APPDATA%`, and the page never asks what
configuration it is in: `listFiles` reports which pack folders are writable
(none, outside Debug) and `Patch.devSource` is what the menu reads.

Assets are the one thing it cannot shadow, and for the reason the whole folder
layout exists: a patch's plugin state names its capture by *absolute installed
path*, which nothing here can rewrite. So the edited document is read beside
the installed assets — which is the case that matters, since the document is
what is being iterated on. Like the catalogue's bypass this is a compile-time
symbol absent outside Debug, never a setting, and it is read-only exactly like
the root it shadows.

A folder holding a `patch.json` at its top level *is* a patch, and `host`
ships it wrapped in a folder named for the package id — so the repo layout is
`content/amalgam-jtm45.windows-x64/{patch.json,assets/}` (one such folder per
platform, since the saved tone bakes that platform's install path) and the
installed layout, on every OS, is `patches/amalgam-jtm45/{patch.json,assets/}`:
the suffix names which build a folder is, never what it installs as. Anything
else ships its own shape, flat, from a plain `content/<id>/`.

There is deliberately no per-type script and no flag saying what to build. The
catalogue entry already answers it: `include` says which files ship,
`installDir` says what kind of pack it is, and `licenseId` says under what
terms. Adding a new kind of authored content is a folder and an entry, not code.
And because the archive is reproducible (`pack.ts` stamps every staged file to a
fixed date before zipping), `host` can hash a fresh build against what the
catalogue already pins: a pack whose files have not changed is skipped, and one
that has changed gets its `version` and every platform's whole asset written
back **together** — the hand-paste this replaces was the easiest way to publish
a hash that did not match its bytes, and with two platforms it is also the
easiest way to leave one of them pinned to last week's archive.

That one zipper also records **Unix file types and modes**, which is what lets a
macOS bundle survive the round trip at all: the Mach-O under `Contents/MacOS` is
archived executable, and a framework's `Versions/Current` is archived as a link
rather than as a second copy of what it points at (archived as content, a
directory link fails outright and a file link is silently followed, breaking the
signature seal over both). `CatalogueInstaller` restores the execute bit on the
way out, because `juce::ZipFile` writes every entry 0644 and reads none of those
bits — an installed bundle whose binary lost `+x` is intact and unloadable.
Only an executable file or a link carries any of this, so a pack of plain data
files still zips to the same bytes on either machine and no published pin moves.

## Where packages land

ProgramData rather than a profile folder, on Windows: these are ordinary VST3s
and IRs the user can point any other host at, so they want a shared,
conventional machine-wide path that every account can reach, and one that a
domain profile does not roam a few hundred megabytes through. `Users` may
create files and folders there by default, so no install needs elevation —
with the caveat that each account owns what it creates, so a second account
can add packages but not overwrite the first account's. Deliberately outside
`%APPDATA%` too — it is native executable payload, and `resolveAppFile`'s
sandbox, which the web page can read and delete within, must not reach it. The
uninstaller leaves the whole folder alone; these are the user's plugins.

macOS splits the two roles, because no stock location plays both. Plugins go
to `~/Library/Audio/Plug-Ins/VST3` — the per-user VST3 convention other hosts
already search; the machine-wide `/Library` is admin-owned, which would break
the no-elevation model. Content goes to `/Users/Shared/Plectrify/<installDir>` —
the one stock path that is both **identical on every machine** (a patch's
plugin state bakes its assets' absolute paths, so a per-user root would
produce packs that only work on their author's account) and user-writable
without elevation, with the same each-account-owns-what-it-creates semantics
ProgramData has — semantics the installer has to *establish* there rather than
inherit. ProgramData carries an ACL granting every account the right to add
something of its own; `/Users/Shared/Plectrify` would be created through the stock
umask as 0755, owned by whichever account installed first, and no second account
could add a package under it — or another patch beside an existing one — without
elevation. So `createSharedContentDirectory` gives each level of that root the
mode `/Users/Shared` itself carries, 1777: anyone may add, the sticky bit keeps
each account able to remove only what it owns, and files stay at the umask that
wrote them. Both roots stay outside the web page's sandbox. Trashing the app
leaves both alone, same promise as the Windows uninstaller.

That mac plugin directory is **not Plectrify's folder** — it is the user's, shared
with every other VST3 installer — so a marker recording that we once wrote
`Foo.vst3` is not on its own a licence to delete the `Foo.vst3` there now. Each
install therefore records an `installedFileFingerprint` (a hash of the bundle's
relative paths and sizes; no file contents, links recorded but never followed,
hidden entries skipped so a `.DS_Store` cannot disown a plugin), and both
destructive paths check it: an install refuses a name it does not account for
rather than clobbering a vendor's build (`another copy is already installed`),
and an uninstall whose fingerprint no longer matches drops the claim and leaves
the file. Plugins only — content markers record none, because on macOS the
content root is shared between accounts while these markers are per-user, and
fingerprinting there would make a second account's install refuse the first
account's files. Records written before fingerprints existed carry none and
behave as they always did, so this is additive on disk and needs no migration.

**Refusing an unclaimed name is a macOS rule, not a universal one.** Only that
directory is shared; the Windows one is `%PROGRAMDATA%\Plectrify\plugins`, a
folder of ours nothing else writes to, where a bundle no marker accounts for can
only be debris from an install of our own. Applying the mac rule there produced
a row that could never be installed again by any means the app offered — Retry
gave the same refusal forever and a restart showed it "not installed" while its
files sat in the load path. So the question "may this be replaced?" is
`mayReplaceManagedPlugin`, and `PluginManager::managedPluginDirectoryIsExclusive`
is the per-OS half of its answer: unclaimed is adoptable on Windows and refused
on macOS. A *claimed* name whose fingerprint has moved is refused on both — the
marker is still there to be removed if the user wants the name managed again.

**And the debris itself is the deeper bug, fixed on both.** A file and the record
of it cannot be written in one step, and quitting in between (the dev loop kills
Plectrify to relink, which is how this was first found) orphaned the file. The
marker is therefore written **twice**: a `MarkerState::pending` claim over the
names about to be written, carrying no version and no fingerprints, and the real
one after every bundle has moved. An empty version reads as not installed and
does not trip the skip-if-current check, while the claim is what makes an
interrupted attempt recoverable rather than permanent — on macOS too, where
adoption is not available. Names are checked against the guard **before** the
first is touched, so a package whose second bundle is somebody else's plugin
refuses outright instead of replacing the first and then failing.

## Tooling

Tooling is TypeScript run through `tsx` (not PowerShell) so the shared parts
work on macOS and Linux as well as Windows — the same rule the root dev/release
scripts now follow; PowerShell survives only as a subprocess utility for the
few Windows-native queries (WMI, Event Log, Authenticode, elevation) in
`scripts/windows.ts`:

```sh
pnpm --dir packaging install
pnpm --dir packaging validate                  # schema + licence rules
pnpm --dir packaging validate -- --verify-assets   # also re-download and re-hash (all platforms)
pnpm --dir packaging test                      # node:test suites (archive determinism)
pnpm --dir packaging setup-r2                  # create/repair the bucket (idempotent)
pnpm --dir packaging keygen                    # once, ever
pnpm --dir packaging publish-catalogue         # key: ~/.plectrify/catalogue-signing.key
pnpm --dir packaging check-updates             # are any pins behind upstream? (per platform)
pnpm --dir packaging import-pictures           # captures of catalogue plugins -> packaging/pictures/
pnpm --dir packaging host-pictures             # upload packaging/pictures/ and pin it
pnpm --dir packaging verify-live               # does the shipped key accept what is live?
# One command each, whichever machine you are at: it builds this platform and
# writes this platform's assets[<slug>] entry. Run both machines per release.
pnpm --dir packaging host-plugin -- --id <id> --version <v> --url <upstream> --sha256 <hash>
pnpm --dir packaging build-plugin -- --id <id> --repo <git url> --tag <tag> --vst3-sdk <sha>
# ...plus what xcodebuild needs, when build-plugin is run on a Mac:
#   --project <path.xcodeproj> --scheme <scheme> --bundle <Name.vst3>
```

`check-updates` answers "is this pin outdated?" with evidence, independently
per platform a package declares. A newer *tag* is not a newer pin: several of
these projects cut source-only releases, and one publishes to a rolling tag
whose asset is replaced in place. It reports the newest release that actually
carries that platform's asset, and compares by asset URL so a rolling tag is
not always "behind" — a project can ship a new Windows build and no mac build,
or vice versa. The exception is a package marked `builtFromSource`, where a
source-only tag *is* a valid upgrade target for every platform we build —
without that flag the per-OS asset filter would hide the newest buildable
release and name an older one as "newer", advising a downgrade.

`host-content` builds the cabinet-IR pack (a `kind: "content"` package). It
selects impulses by reading each WAV's sample rate from its header rather than
by filename, because these packs ship the same impulses at two rates in folders
named for them — matching on the path would silently pick the wrong set if a
folder were ever renamed.

`host-plugin` is for a plugin whose release cannot be unzipped to a `.vst3`.
Every catalogue asset must yield one by unzipping alone — the app will not run
a third-party installer — so for those the bundle is extracted once and
re-hosted, with a `PROVENANCE-<slug>.txt` recording where it came from. Only
for licences that permit redistributing the binary; `validate` refuses a
self-hosted copyleft plugin with no published source. Re-run it on each upstream
release rather than hand-editing a hash.

It is **one command that builds the platform it is run on**, and the three
halves behind it have nothing in common but their purpose. On Windows
(`hostPlugin.windows.ts`) it is the rare case and the invasive one: the upstream
installer is genuinely run on this machine, each VST3 it added or changed is
copied out, and it is uninstalled — with every pre-existing bundle backed up
first, fingerprinted by content rather than by name, and restored afterwards.
Nothing is uploaded if that cleanup does not complete. On macOS
(`hostPlugin.macos.ts`) it is the *common* case — most mac releases ship a
`.dmg`/`.pkg` — and nothing is executed at all: a dmg mounts and a pkg expands
as plain data, and the bundle is copied out with its arm64 slice checked. That
guard is not ceremony either: a mac bundle's permission bits, framework symlinks
and signature seal would not survive extraction on another OS, and the result
would hash fine, validate fine and fail to load. On Linux
(`hostPlugin.linux.ts`) the payload is a tarball the app cannot unpack (it only
unzips), already in VST3 bundle layout: it is unpacked as plain data, each
bundle's `Contents/x86_64-linux/*.so` has its ELF header checked for x86-64 —
upstreams ship arm64, armhf, i686 and riscv64 tarballs side by side — and the
bundles are re-zipped with their exec bits. `--bundle` narrows the pick on
macOS and Linux alike (Surge's tarball carries the synth beside the effects
rack); the link-safe walk and that selection are shared in `hostPlugin.ts`.

`build-plugin` is the harder case: a project that publishes **no** binary for a
platform at all, only source. Neural Amp Modeler went that way after v0.7.13 — its
later tags are source-only and the author's own Windows builds moved to
"Gateway", a separately-copyrighted fork with no published licence that we
therefore cannot redistribute. Since v0.8.2 upstream attaches installers again,
but the licence they show is iPlug2's placeholder, which says the software may
not be distributed, so they are not re-hosted with `host-plugin` while that text
stands. So its MIT source is compiled here and the
resulting VST3 is hosted, which MIT plainly permits. Mark such an entry
`builtFromSource`, with a `sourceUrl` naming the exact tag and `selfHosted` on
every one of its assets — `validate` insists on all three, because a binary we
compiled exists nowhere else to mirror.

Building makes Plectrify the *producer* of a binary rather than its mirror, so two
things follow. Only ever build from a tag: a moving branch is not provenance.
And pin `--vst3-sdk` — upstream's `download-vst3-sdk.sh` takes the SDK from
`master` and then deletes its `.git`, so without the pin a rebuild silently gets
a different SDK and upstream's own builds cannot say which one they used.
`build-plugin` records the repo commit, every submodule SHA, the SDK commit and
the toolchain in the published `PROVENANCE-<slug>.txt`, and runs Steinberg's
VST3 validator against the binary before it will upload anything.

Like `host-plugin`, it is one command that builds the platform it is run on and
writes only that platform's `assets` entry: MSBuild with a discovered toolset on
Windows (`buildPlugin.windows.ts`), xcodebuild plus a codesign and an arm64
slice check on a Mac (`buildPlugin.macos.ts`). Everything that makes the result
defensible rather than merely convenient — the exact-tag clone, the submodule
record, the SDK pin, the validator gate, the reproducible archive — is shared in
`buildPlugin.ts`, so the two cannot drift on the rules that matter. Build both
from the same tag and the same `--vst3-sdk` before publishing: a package's
platforms share one `version`, so half a release is not a release.

## Releasing a new version of a source-built plugin

This is the whole procedure when Neural Amp Modeler (or any `builtFromSource`
entry) cuts a release. The Windows build runs on Windows, the mac build on a
Mac, each about 20 minutes, most of it compiling; both land in the same
catalogue entry under the same `version`, so do them as one publish.

1. **Confirm there is something to do.** `pnpm --dir packaging check-updates`.
   For a `builtFromSource` entry this compares against the newest release of any
   kind, because a source-only tag is a perfectly good build target — that is
   what the flag is for.

2. **Read the release notes before building.** A new tag can move the source
   somewhere we cannot follow: a dependency added under a copyleft or
   no-redistribution licence changes whether the result may be hosted at all.
   The licence audit is per release, not once ever.

3. **Decide the SDK pin.** Re-use the `--vst3-sdk` commit from the current
   `PROVENANCE-<slug>.txt` to change one variable at a time. Take a newer SDK only
   deliberately, and then say so in the commit message.

4. **Build.** One command per platform does clone, build, validate, archive,
   provenance and upload:

   ```sh
   # Windows box:
   pnpm --dir packaging build-plugin -- \
     --id neural-amp-modeler \
     --repo https://github.com/sdatkinson/NeuralAmpModelerPlugin.git \
     --tag <new tag> --vst3-sdk <sha from PROVENANCE-windows-x64.txt>

   # Mac:
   pnpm --dir packaging build-plugin -- \
     --id neural-amp-modeler \
     --repo https://github.com/sdatkinson/NeuralAmpModelerPlugin.git \
     --tag <new tag> --vst3-sdk <same sha> \
     --project NeuralAmpModeler/projects/NeuralAmpModeler-macOS.xcodeproj \
     --scheme <vst3 scheme> --bundle NeuralAmpModeler.vst3
   ```

   Both refuse to upload a binary that fails VST3 validation. Add `--no-upload`
   to rehearse, but note that a rehearsal cannot be promoted: the build is not
   bit-reproducible, so the real run produces a different binary and you must
   take that one's hash.

5. **Update the entry** in `packaging/catalogue.json`: each build's `url`,
   `sha256` and `downloadBytes` go into its own `assets` entry — all three
   together, never one without the others — and both, with the shared
   `version`, in the same publish, so that `version` never describes one
   platform's binary and not the other's.

6. **Verify and publish.**

   ```sh
   pnpm --dir packaging validate -- --verify-assets
   pnpm --dir packaging publish-catalogue
   ```

   `publish-catalogue` bumps `revision` itself; commit the bumped revision and
   the `.sig` so the repo matches what is live.

7. **Install it once through the Packages panel** before calling it done. A
   Debug build reads `packaging/catalogue.json` straight from the source tree
   (unsigned — see `CatalogueInstaller.cpp`), so this can be exercised before
   publishing as well as after. The validator proves the plugin is a conformant
   VST3; only an actual install exercises the download, the hash gate, the
   `include` patterns and the scanner.

If a build ever fails to validate, do not publish it and do not "fix" it by
skipping validation. Diagnose it against the toolset first: the version the
project pins is often absent from the build host, and `build-plugin` prints and
records the substitution it made.
