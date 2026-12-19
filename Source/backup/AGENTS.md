# AGENTS.md — `Source/backup/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## Backup and restore

The per-user root (*Persistence* in the root AGENTS.md) is the user's whole body of work, and until Settings
grew a **Backup** card it had no way out: no export, no import and no file
dialog anywhere in the app. `Source/backup/BackupArchive.{h,cpp}` is the whole feature
— a plain zip named `*.plectrifybackup` holding `settings.json`,
`working-rack.json`, `rigs/`, `patches/` and `backgrounds/` (stored, not
deflated: JPEG does not compress), plus a `plectrify-backup.json`
manifest recording the format version, the writing app version and platform, and
the counts. Any zip tool opens one.

**`writeArchive` names its five sources rather than walking the root**, so a
backup can never grow a file because one appeared beside them. What is left out
is left out for a reason: `tone3000/credentials.json` is a bearer token,
`known_plugins.xml` names this machine's plugin paths, `looper-sessions/` is
bulk, and **`audio_settings.xml` is device state, not work** — restoring another
machine's copy points the app at hardware that is not there, and its mere
presence is what tells `chooseFirstRunAudioDevice` this is not a first run, so a
restored machine would skip the ASIO-preferring choice and land on shared-mode
WASAPI on the built-in microphone. Installed plugins and downloaded captures are
absent too: those are payload the Packages panel and TONE3000 fetch again, not
something Plectrify may put in a file the user carries around.

**The page names no path, in either direction.** It emits `createBackup` /
`restoreBackup` with no payload, and `MainComponent` (the standalone shell,
since the plugin declines `HostCapabilities::backup`) decides where. **Back up
now** asks nothing: it writes into `backups/` in the data root (below), and the
folder button is how a backup leaves the machine. **Restore from file…** opens
a `juce::FileChooser`, so the *user* names a file from anywhere — another
computer's backup — and `resolveAppFile`'s promise, that nothing the web page
asks for reaches outside the data root, still holds. Neither call is a
`request()`: someone can sit in the open dialog for minutes, far past the 15 s
deadline, so the outcome arrives on a `backupState` stream, the
`installPackages` shape. `Result::error` is a short token and the wording lives
in `ui/src/lib/engine/backup.ts`, as `describeInstallError`'s does.

**A restore is total, and gated three ways.** `readArchive` reads and accepts
the manifest *before* deleting anything, so a file that is not a backup — or is
one a newer build wrote — costs nothing; `isBackupEntryName` allow-lists what may
be unpacked (the manifest, the two files, one level under `rigs/` or `patches/`,
nothing else), building on `isSafeArchiveEntryName` rather than restating it;
and the engine takes a safety copy of the data root first (below), which is the
only way back. It also clears
`restore_in_progress` and `working-rack.quarantine.json`: a stale sentinel means
"the last launch died applying the working rack" and would quarantine the
session that just arrived beside it.

**The backups folder** (`Source/backup/SafetyCopies.{h,cpp}`, `backups/` in the
data root) holds two kinds of archive: the user's own, from Back up now, and the
**safety copy** every restore and reset takes first. One `*.plectrifybackup`
each, named for the UTC moment and what wrote it
(`2026-12-19 14-02-33-123 backup.plectrifybackup`,
`… before restore.plectrifybackup`). **Only the safety copies are capped**, at
the newest 50 (`keepCount`, `namesToPrune` counts `isSafetyKind` alone): a
backup the user made on purpose is theirs to delete, and never pushes a copy out
either. The name is the id, sorts by age, and is the only handle the page gets —
`safety::find` accepts nothing that is not an archive's name directly in the
folder, so the page still names no path. The code keeps the "safety copy" names
(`safety::`, `restoreSafetyCopy`, the `safetyCopies` push) for both kinds: they
are listed and put back alike. The Backup card lists the folder from that push
(sent on the boot `requestBackupState`, after every restore and after every
backup) and `restoreSafetyCopy` puts one back; that is a restore like any
other, so it takes a copy of its own and can itself be undone. The card keeps
them collapsed behind one summary row (count, newest kind and age) with a folder
button beside it, which opens the folder in the OS file browser through the
generic `revealAppFolder` — so the folder's name is also `BACKUPS_DIR` in
`ui/src/lib/engine/backup.ts`; keep it in step with `safety::folderName`.
**A restore's copy is written to a pending file and joins the history only
once `readArchive` has started replacing the data root**
(`Result::dataRootChanged`). Writing it into place first was the bug this
replaced: the single `backup-before-restore.plectrifybackup` was overwritten
with the present state a moment before restoring it, so undoing a restore
changed nothing and lost the earlier state. It also keeps a refused file from
costing a slot. A copy that cannot be written refuses the restore
(`undoSnapshot`), as it refuses a reset, because the confirm promised it. The
two single files older builds kept in the root are adopted into the folder on
first use, named from their manifests. A reset spares the folder and a backup
never includes it. `MockEngine` keeps its folder under `plectrify-backups`,
outside the `plectrify.` prefix its reset clears.

**The page reloads afterwards**, by itself, a beat after the line saying what
arrived — and at once if the panel closes first. That is what re-runs
`restorePreviousSession()` against the restored session and re-reads the
restored settings, and it is owed from the moment the files land rather than
from a click: until it happens the page shows the rack and preferences of the
installation the archive replaced. From the moment a restore is asked for,
`JuceEngine.restoringBackup` suppresses `writeWorkingSession` and
`persistAppSettings`, or the page's in-memory copy of that *previous*
installation would be written straight back over what was just restored.

**The whole interaction is one card and no dialog**: the confirm takes over the
Restore row (`InlineConfirmRow`, as every delete row in the app does), and the
progress, the outcome and the standing description are one line under the rows
that changes rather than appears — so the card never grows or shrinks under the
pointer. A modal for this would put a scrim over the whole app and send the
answer to the middle of the screen for a question asked in a corner, while
blocking nothing that is actually blocked: until the OS file dialog opens, the
rest of the app is usable. The status line sits directly under Back up now and
Restore from file…, above the backups list, since it reports on those two.

`MockEngine` implements the flow against `localStorage`, Back up now writing
into its folder key and Restore from file… reading through a file input, so the
confirm, the progress and the result line are all drivable in `pnpm dev`. Its archive is plain JSON and is **not** interchangeable
with the app's zip — its "disk" is `localStorage`, so it never could be.

## Resetting the app

Settings → **Reset** puts the standalone back the way a fresh installation finds
it: rigs, patches, songs, preferences, background images, the working session, the audio setup (so
the first-run device choice and the setup wizard run again), the looper's
recordings and the TONE3000 account, its window state and its cookie profile.
The list is named, not discovered — `plectrify::reset::targets()` in
`Source/backup/AppReset.h`, whose header also explains what it deliberately
spares: everything under the content root (installed packages and downloaded
captures are the user's, the uninstallers' promise), `known_plugins.xml` and the
scan sentinel (dropping them would empty the drawer until a Rescan, since a
launch with packages present settles the starter install without its full scan,
and would re-load a plugin that crashed the last one), `plugin_folders.json`
(the folders those cached entries came from, without which they could no longer
be removed), `backups/` (the user's backups and the safety copies), the
page's own WebView2 profiles (one may be held by a DAW right now), the log and
`crashes/`. The legacy layouts the page still migrates (`presets/`,
`presets.json`, `lastSession.rig`, `working-history.json`) are targets, or the
next launch would bring the old patches and session back.

**The running app cannot clear its own data**, so a reset is scheduled and then
performed by the next process. The shell writes `audio_settings.xml` on the way
out, the TONE3000 window saves its state on close, the page autosaves on a
debounce, and a WebView2 profile cannot be deleted under its browser process.
So `MainComponent::handleResetApp` takes a safety copy of the data root
(`safety::take`, kept by the reset itself), writes the
`reset_pending` marker, starts a new instance with `--plectrify-after-reset`
and quits. That flag makes `moreThanOneInstanceAllowed()` say yes for that one
process, which then takes the very lock JUCE's instance check holds
(`"juceAppLock_" + name`) and blocks until the old process has released it —
the moment its last write is behind it — and keeps it, so later launches still
step aside. `Main.cpp` then runs `performIfScheduled` before the main window
exists, so nothing has read the data root yet. Any launch that finds the marker
performs it, which is what makes the relaunch's failure modes harmless: a reset
interrupted half-way finishes next time, because the marker goes last; and it
goes whatever the pass managed, because a file some other process holds must
not turn every future launch into another wipe — but what it could not remove
is handed to the shell (`reportResetLeftovers`) and reported to the page, with
the names, when it asks on boot (`requestBackupState`): the TONE3000 browser
profile is the likeliest leftover, and an app that looks fresh while their site
still knows the account would be a reset that lied. A relaunch that fails to
start cancels the marker and reports `relaunch` instead of quitting into
nothing — and the relaunch is honest about failing: on macOS and Linux it is a
fork/exec of the executable itself with every inherited descriptor closed and
an exec-failure pipe, because `startAsProcess` there either returns true
unconditionally (NSWorkspace, no completion handler) or hands the new instance
every file and device the old one and its plugins had open. The copy it
takes first is `writeArchive`'s, so loop recordings and the audio setup are not
in it and the confirm row says so; a snapshot that fails for any reason but an
empty root refuses the reset (`snapshot`).

**A reset is refused while a Plectrify plugin runs in a DAW** (`inUse`). The
plugin reads and writes the same root, holds all of it in memory, and would
write it straight back over the wipe on its next autosave; hiding the row inside
the DAW says nothing about what the standalone may do to the DAW. So every
plugin instance holds a `DataRootLease` (`Source/backup/DataRootLease.h`): a
*shared* lock on `data-root.lock` in the data root, which the OS releases with
its handle however the DAW exits, and `handleResetApp` probes it first by
trying for the exclusive lock without waiting. Shared rather than exclusive,
and per handle (`flock` / `LockFileEx`) rather than `juce::InterProcessLock`'s
per-process fcntl lock or named mutex, because a mac DAW hosting both
`Plectrify.vst3` and `Plectrify.component` has one copy of every static per
bundle — so "one lock per process" cannot be arranged, a process-owned lock
would be granted to the second bundle trivially and released for both when
either closed, and a second DAW that found an exclusive lock taken would hold
nothing and vanish from the probe when the first quit. Any number of leases
coexist and the root reads as in use until the last is gone;
`testLeaseIsCountedPerHandle` pins the two-in-one-process case. A relaunch that
cannot take the app lock within 30 s cancels the marker rather than leaving it
armed for a later launch to wipe work the snapshot predates.

It rides the `backupState` stream as action `reset`, gated by the same
`HostCapabilities::backup` and for the same reason, and only ever reports
`working` or `failed` — success is the page ceasing to exist. The page suspends
its autosave on the `working` push, not before sending the event, so a reset the
engine never answers cannot leave the session unsaveable. `MockEngine`
clears its `plectrify.*` localStorage keys and reloads, which is the relaunch's
browser equivalent. One gap on macOS: WKWebView keeps TONE3000's site cookie in
the system's per-app store, outside the data root, so their website may still
recognise the account after Plectrify has forgotten it.
