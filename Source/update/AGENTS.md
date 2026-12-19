# AGENTS.md — `Source/update/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## Updating

The page checks GitHub's API once per launch for the newest release
(`ui/src/features/info/updateCheck.ts`, `updateStore.svelte.ts`) and the
start-up notice (`UpdateNotice.svelte`) says so. What the notice *does* about
it is per platform. On Linux it points at Software Updater, since the .deb
installs an APT source (see *Linux* in [`Source/app/AGENTS.md`](../app/AGENTS.md)). **On Windows and macOS the standalone installs
the update itself** (`HostCapabilities::selfUpdate`, `Source/update/`): the
Install button sends `installUpdate`, and `UpdateInstaller` fetches the
platform's manifest (`release-manifest.json`, `release-manifest-macos.json`;
`update::currentTarget()` names it, the platform slug it must carry and the
installer's extension) from
`/releases/latest/download/` — the same prefix as the download buttons, so
promotion is the switch here too — checks it names a newer version than this
build, downloads the installer it names, verifies the SHA-256 the manifest
pins, starts the installer with `/SILENT`, and quits so it can replace the
files; the installer relaunches the new version when it is done. The old path
was six steps (release page, find the asset, browser warning, SmartScreen, UAC,
the wizard's pages); this is one click and the UAC prompt. The mac path below
the Windows one differs only in what happens after the hash check.

Four things in the Windows run are load-bearing. **The app does not quit when it
launches the installer.** Inno Setup's `Setup.exe` runs as-invoker and
re-spawns itself elevated, so the UAC prompt is Setup's, not the launch's, and
a declined prompt is exit code 2 with nothing on screen — had the app already
quit, the user would be left with no app and no word why. So
`packaging/windows/Plectrify.iss` creates the mutex
`Global\PlectrifyUpdateInProgress` in `InitializeSetup`, which only runs in the
elevated child, and the app polls for it while Setup is alive: mutex seen →
`installing`, quit; Setup gone first → back to the offer (declined) or `failed`.
**Setup then waits for the app to be gone** before it touches a file, by
polling JUCE's single-instance mutex (`juceAppLock_Plectrify`, the same lock a
reset's relaunch waits on in `Main.cpp`), which is released only after the
app's last write; after a minute it stops with a message rather than racing
the exit. **The relaunch is a `[Run]` entry with `runasoriginaluser`**, keyed
on the `/PLECTRIFYRELAUNCH=1` parameter the app passes: the ordinary
`postinstall` entry never fires under `/SILENT`, and an elevated Plectrify
would run WebView2 as administrator and own what it writes into the profile.
And **Setup is run with `/NOCLOSEAPPLICATIONS` and without
`/SUPPRESSMSGBOXES`**: in silent mode Restart Manager would close a program
holding a file "without asking", and the program would be the user's DAW; a
suppressed message box answers file-in-use with Abort and leaves no app on
screen. The app refuses the run outright while a plugin instance holds the
data root (`dataRootInUseElsewhere`, the reset's probe — the installer
replaces the bundle the DAW has loaded) and while a Packages-panel install is
in flight (the quit would cut it short), and blocks Auto Standby for its
duration — on both platforms.

**On macOS the prompt is ours, so there is no handshake.** The pkg is unsigned
and not notarized, but Gatekeeper only blocks a *quarantined* one, the
quarantine attribute is set by the browser that downloaded it, and `installer`
run as root makes no assessment — so the Open Anyway step a first install meets
is never met by an update. (That is the design assumption; step 0 of
`packaging/macos/UPDATE-TESTING.md` checks it.) `launch()` runs osascript with
`do shell script … with administrator privileges`, the native password dialog,
whose script backgrounds a root job and returns: exit 0 → `installing`, quit; a
declined dialog is a non-zero exit carrying userCanceledErr (-128) → back to the
offer. Every value reaches that job as an osascript argument through `quoted
form of`, never spliced into script text. The job (`update::macInstallScript`,
pinned in the CTest) **waits for the app's pid to be gone** (at most a minute,
so the reopen starts the new bundle rather than activating the old process),
**copies the pkg into a fresh root-owned `/tmp` directory with `cp -X` and
hashes the copy again** — the download sits in a folder every process of the
user can write, and the copy is what root installs — runs `installer -pkg …
-target /`, and **reopens `/Applications/Plectrify.app` as the user**
(`launchctl asuser <uid> sudo -u '#<uid>' open`), whether the install worked or
not, the twin of `runasoriginaluser`. The old process keeps its inodes while
the bundle is replaced under it, which is why quitting after the password is
safe. What the Developer Program would still buy is unchanged: TCC keys an
ad-hoc app by its cdhash, so the microphone permission is asked again after
every update, and the first install keeps its Open Anyway step and no
publisher name.

The download lands in `<temp>/Plectrify/updates/`, not the per-user root:
that is roaming `%APPDATA%` on Windows, and a 40 MB installer has no business
roaming (on macOS JUCE's temp directory is `~/Library/Caches/Plectrify`). The next launch empties the folder (a file the still-running Setup
holds fails to delete and goes the time after). A file our own process writes
carries no Mark-of-the-Web, so SmartScreen never interposes; the hash check is
therefore the integrity gate, and both the manifest and the installer come
over TLS from the same GitHub release. The installer is still unsigned, so the
UAC prompt reads "Unknown publisher" — code signing is the fix for that, not
anything here. It rides the `updateInstallState` stream rather than
`request()`, the `installPackages`/`backupState` shape (a download outlives
the 15 s deadline, and a page reloaded mid-download asks for the last state on
boot); phases, reducer and wording are in `ui/src/lib/engine/updateInstall.ts`,
the pure rules — what a manifest must say, which version counts as newer, the
installer's command line — in `UpdateManifest.h` with the
`Plectrify.UpdateManifest` CTest. `STANDALONE_CAPABILITIES.selfUpdate` is the
one capability that defaults to **false** on the page: an engine older than
the field has no handler for the event. A Debug build honours
`PLECTRIFY_UPDATE_BASE_URL`, a directory holding a manifest and installer of
one's own, which is how the whole run is exercised against a build that has
not shipped — `packaging/windows/UPDATE-TESTING.md` and
`packaging/macos/UPDATE-TESTING.md` are the recipes, variants included.
