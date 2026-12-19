#pragma once

#include <JuceHeader.h>

#include "BackupArchive.h"

/**
    The backups folder: the user's own backups, and the safety copies a restore
    and a reset take of what they are about to replace.

    Settings → Back up now writes the current state into `<data root>/backups/`
    with no file dialog, and those are never removed by anything here: the user
    made them on purpose. Restore and reset are total — a restore replaces every
    rig, patch, song and setting with an archive's, a reset erases them — so
    each first writes a safety copy of the current state into the same folder,
    and of those the newest `keepCount` are kept. All of them are backup
    archives (BackupArchive.h). The Backup card lists the folder and can put any
    one back, which is itself a restore and so takes a copy of its own: going
    back can always be undone too.

    NAMES. One file per archive, named for the moment it was taken (UTC) and what
    took it: "2026-12-19 14-02-33-123 backup.plectrifybackup" for the user's own,
    "2026-12-19 14-02-33-123 before restore.plectrifybackup" for a copy. The name
    is the copy's id, the page's only handle on it, and sorts by age, so pruning
    and listing need no index and a file manager shows the history in order.
    Anything in the folder that does not match the pattern is not a copy, is
    never listed and never pruned.

    THE ORDER A RESTORE TAKES THINGS IN. The copy is written to a pending file
    first and moved into the history only once readArchive has started changing
    the data root. Writing it straight into place used to be one fixed file,
    backup-before-restore.plectrifybackup, written before the archive was read,
    and restoring *that* file to undo a restore overwrote it with the present
    state a moment before reading it back: the restore changed nothing and the
    only copy of the earlier state was gone. It also means a restore that
    refuses the file (not a backup, too new) costs no slot in the history.

    LEGACY. Older builds kept exactly one copy of each kind, at
    backup-before-restore.plectrifybackup and backup-before-reset.plectrifybackup
    in the data root. Every entry point here moves them into the folder first,
    named from their manifest's createdAt, so the history starts with them.

    WHAT KEEPS THEM. A reset spares the folder (it is not one of AppReset's
    named targets) and a backup never includes it (writeArchive names its
    sources). Standalone only, like everything in this slice.

    THREADING. Message thread, as BackupArchive.
*/
namespace plectrify::safety
{

/** The folder under the data root, and how many safety copies it keeps. The
    user's own backups are not counted and never pruned. */
inline const char* const folderName = "backups";
inline constexpr int     keepCount  = 50;

/** What took an archive: the user (Back up now), or a restore or reset. */
inline const char* const backupKind  = "backup";
inline const char* const restoreKind = "restore";
inline const char* const resetKind   = "reset";

/** Whether archives of this kind are safety copies, which are capped. */
bool isSafetyKind (const juce::String& kind);

/** The single copies older builds kept in the data root, adopted on first use. */
inline const char* const legacyRestoreName = "backup-before-restore.plectrifybackup";
inline const char* const legacyResetName   = "backup-before-reset.plectrifybackup";

/** One copy, as the Backup card lists it. */
struct Copy
{
    juce::String id;        ///< the file name, which is also how the page names it
    juce::String kind;      ///< backupKind, restoreKind or resetKind
    juce::String createdAt; ///< ISO-8601 from the manifest
    int          rigs    = 0;
    int          patches = 0;
    juce::File   file;
};

//==============================================================================
// Pure rules — no filesystem, covered by Tests/backup/BackupArchiveTests.cpp.

/** "2026-12-19 14-02-33-123 before restore.plectrifybackup" (or "… backup.…"
    for backupKind) for `when` in UTC. */
juce::String fileNameFor (juce::Time when, const juce::String& kind);

/** The kind when `fileName` is an archive's name in this folder, otherwise
    empty. */
juce::String kindOf (const juce::String& fileName);

/** Of these file names, the safety copies beyond the newest `keep`, oldest
    last. The user's own backups and names that are not archives are never
    returned. */
juce::StringArray namesToPrune (const juce::StringArray& fileNames, int keep);

//==============================================================================
// The I/O.

/** Every archive in the folder, the user's and the safety copies, newest first. A file whose manifest cannot be read
    is still listed, with what its name says. */
juce::Array<Copy> list (const juce::File& dataRoot);

/** The copy with this id, or File() when there is none. Only a name `list`
    would return is accepted, so the page can name nothing outside the folder. */
juce::File find (const juce::File& dataRoot, const juce::String& id);

/** Writes the current state as a new archive of `kind` and prunes the safety
    copies to keepCount. "empty" (nothing to copy) is reported as BackupArchive
    reports it, and writes nothing. */
backup::Result take (const juce::File& dataRoot, const juce::String& kind,
                     const juce::String& appVersion);

/** readArchive (`source` into `dataRoot`) with a copy of what it replaces.

    Refused with "undoSnapshot", and nothing touched, when there is something to
    copy and the copy cannot be written: the confirm promised it. The copy
    joins the history only once the restore has changed the data root, and is
    discarded when it never got that far. `source` may be one of the copies. */
backup::Result restore (const juce::File& source, const juce::File& dataRoot,
                        const juce::String& appVersion);

} // namespace plectrify::safety
