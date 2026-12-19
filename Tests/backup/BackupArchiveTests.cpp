#include <JuceHeader.h>

#include "AppReset.h"
#include "BackupArchive.h"
#include "DataRootLease.h"
#include "SafetyCopies.h"

#include <iostream>

// Offline coverage for backup and restore. Two things are worth testing here
// and both are about damage: which zip entries a restore will write into the
// data root — the destination is the web page's file sandbox, so an entry named
// tone3000/credentials.json or audio_settings.xml must not land — and whether a
// round trip through a real archive preserves exactly the files the format
// claims and removes exactly the ones it replaces.

namespace
{
int failures = 0;

void check (bool condition, const juce::String& what)
{
    if (! condition)
    {
        ++failures;
        std::cerr << "FAIL " << what << "\n";
    }
}

/** A scratch directory that removes itself, so a failing assertion cannot leave
    a tree behind for the next run to trip over. */
struct ScratchDir
{
    explicit ScratchDir (const juce::String& name)
        : dir (juce::File::getSpecialLocation (juce::File::tempDirectory)
                   .getChildFile ("PlectrifyBackupTests")
                   .getChildFile (name))
    {
        dir.deleteRecursively();
        dir.createDirectory();
    }

    ~ScratchDir() { dir.deleteRecursively(); }

    juce::File dir;
};

void write (const juce::File& file, const juce::String& text)
{
    file.getParentDirectory().createDirectory();
    file.replaceWithText (text);
}

//==============================================================================
void testEntryAllowList()
{
    using plectrify::backup::isBackupEntryName;

    check (isBackupEntryName ("plectrify-backup.json"), "the manifest is allowed");
    check (isBackupEntryName ("settings.json"), "settings.json is allowed");
    check (isBackupEntryName ("working-rack.json"), "the working session is allowed");
    check (isBackupEntryName ("rigs/index.json"), "the rig index is allowed");
    check (isBackupEntryName ("rigs/blues-rig-e34bddf7.rig"), "a rig file is allowed");
    check (isBackupEntryName ("patches/patch-00d42dc8.patch"), "a patch file is allowed");
    check (isBackupEntryName ("backgrounds/0123456789abcdef.jpg"), "a background is allowed");
    check (isBackupEntryName ("backgrounds/0123456789abcdef.preview.jpg"),
           "a background's preview is allowed");
    check (! isBackupEntryName ("backgrounds/nested/x.jpg"), "a nested background path is refused");

    // Traversal and absolute paths, which isSafeArchiveEntryName owns.
    check (! isBackupEntryName ("../settings.json"), "a parent escape is refused");
    check (! isBackupEntryName ("rigs/../../settings.json"), "a nested escape is refused");
    check (! isBackupEntryName ("/etc/passwd"), "an absolute path is refused");
    check (! isBackupEntryName ("C:/Windows/system32/x.dll"), "a drive letter is refused");
    check (! isBackupEntryName ("//server/share/x"), "a UNC path is refused");

    // The narrowing this format adds on top. Each of these is a real file in
    // the data root that a backup must never carry back in.
    check (! isBackupEntryName ("tone3000/credentials.json"),
           "a TONE3000 credential entry is refused");
    check (! isBackupEntryName ("audio_settings.xml"),
           "another machine's audio device is refused");
    check (! isBackupEntryName ("known_plugins.xml"), "the scan cache is refused");
    check (! isBackupEntryName ("looper-sessions/index.json"), "looper sessions are refused");
    check (! isBackupEntryName ("WebView2/Default/Cookies"), "a browser profile is refused");

    // Shape rules.
    check (! isBackupEntryName ("rigs/nested/deep.rig"), "a nested rig path is refused");
    check (! isBackupEntryName ("rigs/"), "a directory entry is refused");
    check (! isBackupEntryName ("rigs/.hidden"), "a dotfile inside rigs/ is refused");
    check (! isBackupEntryName ("rigs/."), "a bare dot inside rigs/ is refused");
    check (! isBackupEntryName ("rigs"), "the bare folder name is refused");
    check (! isBackupEntryName (""), "an empty name is refused");

    // Backslashes: a zip written on Windows by a careless tool. The allow-list
    // must read them as separators rather than as part of a file name, or
    // "rigs\\..\\..\\settings.json" would pass as one plain name.
    check (! isBackupEntryName ("rigs\\nested\\deep.rig"),
           "a backslash-separated nested path is refused");
}

void testManifest()
{
    using namespace plectrify::backup;

    const juce::Time when (2026, 7, 19, 21, 34);
    const auto document = buildManifest (3, 7, "1.2.3", when, 2);

    Manifest manifest;
    check (parseManifest (document, manifest), "a manifest this build wrote parses");
    check (manifest.formatVersion == formatVersion, "the format version round-trips");
    check (manifest.rigs == 3 && manifest.patches == 7 && manifest.backgrounds == 2,
           "the counts round-trip");
    check (manifest.appVersion == "1.2.3", "the writing app version is recorded");
    check (manifest.platform.isNotEmpty(), "the writing platform is recorded");
    check (manifest.createdAt.startsWith ("2026-08-19"), "the creation time is recorded");

    // The version ceiling. A newer build's archive is refused whole rather than
    // half-restored — the same reasoning as the catalogue's schemaVersion gate.
    check (! parseManifest (juce::JSON::parse (R"({"format":"plectrify-backup","formatVersion":99})"),
                            manifest),
           "a newer format version is refused");
    check (! parseManifest (juce::JSON::parse (R"({"format":"plectrify-backup","formatVersion":0})"),
                            manifest),
           "a zero format version is refused");
    check (! parseManifest (juce::JSON::parse (R"({"format":"something-else","formatVersion":1})"),
                            manifest),
           "another format is refused");
    check (! parseManifest (juce::JSON::parse ("[]"), manifest), "a non-object is refused");
    check (! parseManifest (juce::var(), manifest), "a void document is refused");
}

//==============================================================================
void testRoundTrip()
{
    using namespace plectrify::backup;

    ScratchDir source ("source");
    ScratchDir target ("target");

    write (source.dir.getChildFile ("settings.json"), R"({"theme":"light"})");
    write (source.dir.getChildFile ("working-rack.json"), R"({"modules":[]})");
    write (source.dir.getChildFile ("rigs/index.json"), R"([{"id":"r1"}])");
    write (source.dir.getChildFile ("rigs/blues-r1.rig"), R"({"modules":["amp"]})");
    write (source.dir.getChildFile ("patches/patch-a.patch"), R"({"name":"Crunch"})");
    write (source.dir.getChildFile ("patches/patch-b.patch"), R"({"name":"Clean"})");
    write (source.dir.getChildFile ("backgrounds/0123456789abcdef.jpg"), "jpeg");
    write (source.dir.getChildFile ("backgrounds/0123456789abcdef.preview.jpg"), "small");

    // Present in the data root, and none of it the user's work.
    write (source.dir.getChildFile ("tone3000/credentials.json"), R"({"token":"secret"})");
    write (source.dir.getChildFile ("audio_settings.xml"), "<DEVICESETUP/>");
    write (source.dir.getChildFile ("known_plugins.xml"), "<KNOWNPLUGINS/>");
    write (source.dir.getChildFile ("looper-sessions/index.json"), "[]");

    const auto archive = source.dir.getParentDirectory().getChildFile ("round-trip.plectrifybackup");
    const juce::ScopeGuard cleanup { [&] { archive.deleteFile(); } };

    const auto written = writeArchive (archive, source.dir, "1.2.3");
    check (written.ok && written.error.isEmpty(), "writing an archive succeeds");
    check (written.rigs == 1 && written.patches == 2 && written.backgrounds == 1,
           "the write reports what it archived");
    check (archive.existsAsFile() && archive.getSize() > 0, "the archive is on disk");

    // Nothing outside the four sources may be in the archive at all — the
    // allow-list on the way back in is the second gate, not the only one.
    {
        juce::ZipFile zip (archive);
        for (int i = 0; i < zip.getNumEntries(); ++i)
        {
            const auto name = zip.getEntry (i)->filename;
            check (isBackupEntryName (name), "archived entry " + name + " is one this format writes");
        }
        check (zip.getEntry ("tone3000/credentials.json") == nullptr,
               "the TONE3000 credential is not in the archive");
        check (zip.getEntry ("audio_settings.xml") == nullptr,
               "the audio device state is not in the archive");
        check (zip.getEntry ("known_plugins.xml") == nullptr,
               "the scan cache is not in the archive");
    }

    // A destination with its own contents: what the format writes must be
    // replaced, and everything else left exactly alone.
    write (target.dir.getChildFile ("settings.json"), R"({"theme":"dark"})");
    write (target.dir.getChildFile ("rigs/stale-r9.rig"), R"({"modules":[]})");
    write (target.dir.getChildFile ("patches/patch-old.patch"), R"({"name":"Old"})");
    write (target.dir.getChildFile ("backgrounds/fedcba9876543210.jpg"), "old");
    write (target.dir.getChildFile ("audio_settings.xml"), "<THISMACHINE/>");
    write (target.dir.getChildFile ("known_plugins.xml"), "<SCANNEDHERE/>");
    write (target.dir.getChildFile ("restore_in_progress"), "restoring");
    write (target.dir.getChildFile ("working-rack.quarantine.json"), "{}");

    const auto read = readArchive (archive, target.dir);
    check (read.ok && read.error.isEmpty(), "reading the archive succeeds");
    check (read.rigs == 1 && read.patches == 2 && read.backgrounds == 1,
           "the read reports what it restored");
    check (target.dir.getChildFile ("backgrounds/0123456789abcdef.jpg").loadFileAsString() == "jpeg"
               && target.dir.getChildFile ("backgrounds/0123456789abcdef.preview.jpg").existsAsFile(),
           "a background arrives with its preview");
    check (! target.dir.getChildFile ("backgrounds/fedcba9876543210.jpg").existsAsFile(),
           "a background the archive does not carry is gone");

    check (target.dir.getChildFile ("rigs/blues-r1.rig").loadFileAsString() == R"({"modules":["amp"]})",
           "a rig arrives with its contents");
    check (target.dir.getChildFile ("patches/patch-a.patch").existsAsFile()
               && target.dir.getChildFile ("patches/patch-b.patch").existsAsFile(),
           "both patches arrive");
    check (target.dir.getChildFile ("rigs/index.json").existsAsFile(), "the rig index arrives");
    check (target.dir.getChildFile ("settings.json").loadFileAsString() == R"({"theme":"light"})",
           "settings.json is replaced, not merged");
    check (target.dir.getChildFile ("working-rack.json").existsAsFile(),
           "the working session arrives");

    check (! target.dir.getChildFile ("rigs/stale-r9.rig").existsAsFile(),
           "a rig the archive does not carry is gone");
    check (! target.dir.getChildFile ("patches/patch-old.patch").existsAsFile(),
           "a patch the archive does not carry is gone");

    // A stale sentinel would quarantine the session that just arrived beside it.
    check (! target.dir.getChildFile ("restore_in_progress").existsAsFile(),
           "the session-restore sentinel is cleared");
    check (! target.dir.getChildFile ("working-rack.quarantine.json").existsAsFile(),
           "a previous quarantine is cleared");

    check (target.dir.getChildFile ("audio_settings.xml").loadFileAsString() == "<THISMACHINE/>",
           "this machine's audio device is left alone");
    check (target.dir.getChildFile ("known_plugins.xml").loadFileAsString() == "<SCANNEDHERE/>",
           "this machine's scan cache is left alone");
    check (! target.dir.getChildFile ("plectrify-backup.json").existsAsFile(),
           "the manifest is not unpacked into the data root");
    check (! target.dir.getChildFile ("tone3000").exists(),
           "no TONE3000 folder is created in the destination");
}

void testEmptyRootIsRefused()
{
    ScratchDir empty ("empty");

    const auto archive = empty.dir.getParentDirectory().getChildFile ("empty.plectrifybackup");
    const juce::ScopeGuard cleanup { [&] { archive.deleteFile(); } };

    const auto written = plectrify::backup::writeArchive (archive, empty.dir, "1.2.3");
    check (! written.ok && written.error.isNotEmpty(), "a data root with nothing in it is refused");
    check (! archive.existsAsFile(), "a refused backup writes no file");
}

void testBadArchivesCostNothing()
{
    using namespace plectrify::backup;

    ScratchDir target ("bad-target");
    write (target.dir.getChildFile ("settings.json"), R"({"theme":"dark"})");
    write (target.dir.getChildFile ("rigs/keep-me.rig"), R"({"modules":[]})");

    const auto survived = [&] (const juce::String& what)
    {
        check (target.dir.getChildFile ("settings.json").loadFileAsString() == R"({"theme":"dark"})"
                   && target.dir.getChildFile ("rigs/keep-me.rig").existsAsFile(),
               what);
    };

    // Not a zip at all.
    ScratchDir junk ("junk");
    const auto notAZip = junk.dir.getChildFile ("holiday.jpg");
    write (notAZip, "this is not a zip file");
    auto result = readArchive (notAZip, target.dir);
    check (! result.ok && result.error.isNotEmpty(), "a file that is not an archive is refused");
    survived ("a file that is not an archive leaves the data root untouched");

    // A file that does not exist.
    result = readArchive (junk.dir.getChildFile ("absent.plectrifybackup"), target.dir);
    check (! result.ok, "a missing file is refused");
    survived ("a missing file leaves the data root untouched");

    // A real zip carrying a manifest from a build that does not exist yet, plus
    // a rig — so a restore that ignored the version would visibly overwrite.
    const auto future = junk.dir.getChildFile ("future.plectrifybackup");
    {
        juce::ZipFile::Builder builder;
        const juce::String manifest (R"({"format":"plectrify-backup","formatVersion":99})");
        builder.addEntry (std::make_unique<juce::MemoryInputStream> (
                              manifest.toRawUTF8(), (size_t) manifest.getNumBytesAsUTF8(), true),
                          9, manifestEntryName, juce::Time::getCurrentTime());

        const juce::String rig (R"({"modules":["from-the-future"]})");
        builder.addEntry (std::make_unique<juce::MemoryInputStream> (
                              rig.toRawUTF8(), (size_t) rig.getNumBytesAsUTF8(), true),
                          9, "rigs/future.rig", juce::Time::getCurrentTime());

        juce::FileOutputStream out (future);
        builder.writeToStream (out, nullptr);
    }

    result = readArchive (future, target.dir);
    check (! result.ok && result.error.isNotEmpty(), "a newer format version is refused");
    survived ("a newer format version leaves the data root untouched");
    check (! target.dir.getChildFile ("rigs/future.rig").existsAsFile(),
           "nothing from a refused archive is unpacked");

    // A zip with no manifest — an ordinary zip someone renamed.
    const auto noManifest = junk.dir.getChildFile ("plain.plectrifybackup");
    {
        juce::ZipFile::Builder builder;
        const juce::String payload ("hello");
        builder.addEntry (std::make_unique<juce::MemoryInputStream> (
                              payload.toRawUTF8(), (size_t) payload.getNumBytesAsUTF8(), true),
                          9, "readme.txt", juce::Time::getCurrentTime());

        juce::FileOutputStream out (noManifest);
        builder.writeToStream (out, nullptr);
    }

    result = readArchive (noManifest, target.dir);
    check (! result.ok && result.error.isNotEmpty(), "an archive with no manifest is refused");
    survived ("an archive with no manifest leaves the data root untouched");
}

void testHostileArchiveIsFiltered()
{
    using namespace plectrify::backup;

    ScratchDir target ("hostile-target");
    ScratchDir junk ("hostile-junk");

    // A valid manifest, so the archive passes the gate and the per-entry
    // allow-list is what has to hold.
    const auto hostile = junk.dir.getChildFile ("hostile.plectrifybackup");
    {
        juce::ZipFile::Builder builder;
        const auto manifest = juce::JSON::toString (
            buildManifest (1, 0, "1.2.3", juce::Time::getCurrentTime()));
        builder.addEntry (std::make_unique<juce::MemoryInputStream> (
                              manifest.toRawUTF8(), (size_t) manifest.getNumBytesAsUTF8(), true),
                          9, manifestEntryName, juce::Time::getCurrentTime());

        const juce::String payload ("payload");
        for (const auto* name : { "tone3000/credentials.json",
                                  "audio_settings.xml",
                                  "known_plugins.xml",
                                  "rigs/nested/deep.rig" })
            builder.addEntry (std::make_unique<juce::MemoryInputStream> (
                                  payload.toRawUTF8(), (size_t) payload.getNumBytesAsUTF8(), true),
                              9, name, juce::Time::getCurrentTime());

        // The one legitimate entry, so the restore has something to succeed at.
        builder.addEntry (std::make_unique<juce::MemoryInputStream> (
                              payload.toRawUTF8(), (size_t) payload.getNumBytesAsUTF8(), true),
                          9, "rigs/good.rig", juce::Time::getCurrentTime());

        juce::FileOutputStream out (hostile);
        builder.writeToStream (out, nullptr);
    }

    const auto result = readArchive (hostile, target.dir);
    check (result.ok, "an archive with unwanted entries still restores its good ones");
    check (target.dir.getChildFile ("rigs/good.rig").existsAsFile(), "the allowed rig arrives");
    check (result.rigs == 1, "only the allowed rig is counted");

    check (! target.dir.getChildFile ("tone3000/credentials.json").existsAsFile(),
           "a credential entry is not written");
    check (! target.dir.getChildFile ("audio_settings.xml").existsAsFile(),
           "an audio-settings entry is not written");
    check (! target.dir.getChildFile ("known_plugins.xml").existsAsFile(),
           "a scan-cache entry is not written");
    check (! target.dir.getChildFile ("rigs/nested/deep.rig").existsAsFile(),
           "a nested rig entry is not written");
}

//==============================================================================
//==============================================================================
// The backups folder. What matters: a restore from a copy brings that copy's
// state back (it used to overwrite its own source first), a refused file costs
// no slot, the safety copies stop at keepCount while the user's own backups are
// never pruned, and the folder admits no other name.
void testSafetyCopyNames()
{
    using namespace plectrify::safety;

    const auto name = fileNameFor (juce::Time::getCurrentTime(), restoreKind);
    check (kindOf (name) == restoreKind, "a restore copy's name reads back as one: " + name);
    check (kindOf (fileNameFor (juce::Time::getCurrentTime(), resetKind)) == resetKind,
           "a reset copy's name reads back as one");
    check (name.endsWith (" before restore.plectrifybackup"), "the name says what took it");

    const auto own = fileNameFor (juce::Time::getCurrentTime(), backupKind);
    check (own.endsWith (" backup.plectrifybackup") && ! own.contains ("before"),
           "the user's own backup is named as one: " + own);
    check (kindOf (own) == backupKind, "the user's own backup reads back as one");
    check (! isSafetyKind (backupKind) && isSafetyKind (restoreKind) && isSafetyKind (resetKind),
           "only restore and reset copies are safety copies");

    for (const auto* notACopy : { "", ".pending.plectrifybackup", "notes.txt",
                                  "backup-before-restore.plectrifybackup",
                                  "2026-12-19 14-02-33-123 before lunch.plectrifybackup",
                                  "2026-12-19 14-02-33-123 before backup.plectrifybackup",
                                  "2026-12-19 14-02-33-123 before restore.zip",
                                  "../2026-12-19 14-02-33-123 before restore.plectrifybackup",
                                  "2026-12-19/14-02-33-123 before restore.plectrifybackup" })
        check (kindOf (notACopy).isEmpty(), juce::String ("not a copy: ") + notACopy);

    juce::StringArray names { "notes.txt", ".pending.plectrifybackup" };
    for (int i = 0; i < 25; ++i)
        names.add ("2026-12-" + juce::String (i + 1).paddedLeft ('0', 2) + " 10-00-00-000 before "
                   + (i % 2 == 0 ? "restore" : "reset") + ".plectrifybackup");
    // The user's own, older than every copy: still never pruned.
    for (int i = 0; i < 5; ++i)
        names.add ("2026-11-0" + juce::String (i + 1) + "10-00-00-000 backup.plectrifybackup");

    const auto pruned = namesToPrune (names, 20);
    check (pruned.size() == 5, "five of twenty-five copies are pruned, holds " + juce::String (pruned.size()));
    for (const auto& name : pruned)
        check (! name.endsWith (" backup.plectrifybackup"), "the user's own backup is never pruned: " + name);
    check (! pruned.contains ("notes.txt") && ! pruned.contains (".pending.plectrifybackup"),
           "pruning never touches a file that is not a copy");
    check (pruned.contains ("2026-12-01 10-00-00-000 before restore.plectrifybackup")
               && pruned.contains ("2026-12-05 10-00-00-000 before restore.plectrifybackup")
               && ! pruned.contains ("2026-12-06 10-00-00-000 before reset.plectrifybackup"),
           "the oldest are the ones pruned");
    check (namesToPrune (names, 30).isEmpty(), "nothing is pruned under the limit");
}

void testRestoreFromItsOwnCopy()
{
    using namespace plectrify;

    ScratchDir scratch ("safety-undo");
    const auto root = scratch.dir;

    write (root.getChildFile ("settings.json"), R"({"theme":"first"})");
    write (root.getChildFile ("patches/first.patch"), R"({"name":"First"})");

    // A backup of a different state, restored over the first.
    ScratchDir other ("safety-undo-other");
    write (other.dir.getChildFile ("settings.json"), R"({"theme":"second"})");
    write (other.dir.getChildFile ("patches/second.patch"), R"({"name":"Second"})");
    const auto archive = other.dir.getParentDirectory().getChildFile ("second.plectrifybackup");
    const juce::ScopeGuard cleanup { [&] { archive.deleteFile(); } };
    check (backup::writeArchive (archive, other.dir, "1.2.3").ok, "the second state is archived");

    check (safety::restore (archive, root, "1.2.3").ok, "the second state is restored");
    check (root.getChildFile ("patches/second.patch").existsAsFile(), "the second state is in place");

    auto copies = safety::list (root);
    check (copies.size() == 1 && copies[0].kind == safety::restoreKind,
           "the restore left one copy, of the restore kind");
    check (copies[0].patches == 1, "the copy's manifest counts are listed");

    // Undo: restore that copy. It must bring the first state back, and leave a
    // copy of the second behind so the undo can be undone in turn.
    const auto copy = safety::find (root, copies[0].id);
    check (copy.existsAsFile(), "the copy is found by its id");
    check (safety::restore (copy, root, "1.2.3").ok, "restoring the copy succeeds");
    check (root.getChildFile ("settings.json").loadFileAsString() == R"({"theme":"first"})"
               && root.getChildFile ("patches/first.patch").existsAsFile()
               && ! root.getChildFile ("patches/second.patch").existsAsFile(),
           "restoring the copy brings the first state back");

    copies = safety::list (root);
    check (copies.size() == 2, "the undo took a copy of its own");
    check (copy.existsAsFile(), "the copy that was restored is still there");
    check (! root.getChildFile ("backups/.pending.plectrifybackup").exists(),
           "no pending file is left behind");

    // A file that is not a backup changes nothing and takes no slot.
    const auto junk = root.getChildFile ("junk.plectrifybackup");
    write (junk, "not a zip");
    const auto refused = safety::restore (junk, root, "1.2.3");
    check (! refused.ok && ! refused.dataRootChanged, "a file that is not a backup is refused untouched");
    check (safety::list (root).size() == 2, "a refused restore takes no slot");

    // find() names nothing outside the folder.
    check (safety::find (root, "../settings.json") == juce::File(), "find refuses a path");
    check (safety::find (root, "2000-01-01 00-00-00-000 before restore.plectrifybackup") == juce::File(),
           "find refuses a copy that does not exist");
}

void testSafetyCopiesAreCappedAndAdoptLegacy()
{
    using namespace plectrify;

    ScratchDir scratch ("safety-cap");
    const auto root = scratch.dir;
    write (root.getChildFile ("settings.json"), "{}");

    // The single copy an older build kept, which joins the history first.
    ScratchDir legacySource ("safety-cap-legacy");
    write (legacySource.dir.getChildFile ("settings.json"), R"({"legacy":true})");
    check (backup::writeArchive (root.getChildFile (safety::legacyResetName), legacySource.dir, "0.1.0").ok,
           "a legacy copy is written");

    auto copies = safety::list (root);
    check (copies.size() == 1 && copies[0].kind == safety::resetKind, "the legacy copy is adopted as a reset copy");
    check (! root.getChildFile (safety::legacyResetName).exists(), "the legacy file left the data root");

    // The user's own backup, older than every copy that follows.
    check (safety::take (root, safety::backupKind, "1.2.3").ok, "Back up now writes into the folder");

    for (int i = 0; i < safety::keepCount + 3; ++i)
        check (safety::take (root, safety::restoreKind, "1.2.3").ok, "copy " + juce::String (i) + " is taken");

    copies = safety::list (root);
    check (copies.size() == safety::keepCount + 1, "the folder keeps " + juce::String (safety::keepCount)
                                                       + " copies and the backup, holds " + juce::String (copies.size()));
    for (int i = 1; i < copies.size(); ++i)
        check (copies[i - 1].id > copies[i].id, "the list is newest first");
    check (copies.getLast().kind == safety::backupKind, "the user's backup, the oldest, was kept");
    for (const auto& c : copies)
        check (c.kind != safety::resetKind, "the adopted copy, the oldest safety copy, was pruned first");

    // Nothing to copy: refused as a backup is, and the folder unchanged.
    ScratchDir empty ("safety-cap-empty");
    check (safety::take (empty.dir, safety::resetKind, "1.2.3").error == "empty",
           "an empty data root has nothing to copy");
}

// Reset. The danger runs both ways: a reset that leaves a target behind brings
// the old installation back on the next launch, and one that reaches past its
// list deletes the scan cache, the crash blacklist or the only undo archive.
void testResetDoesNothingUnlessScheduled()
{
    ScratchDir scratch ("reset-unscheduled");
    const auto root = scratch.dir;
    write (root.getChildFile ("settings.json"), "{}");
    write (root.getChildFile ("rigs/index.json"), "[]");

    const auto outcome = plectrify::reset::performIfScheduled (root);

    check (! outcome.ran, "an unscheduled pass reports that it did nothing");
    check (root.getChildFile ("settings.json").existsAsFile(), "an unscheduled pass keeps settings.json");
    check (root.getChildFile ("rigs/index.json").existsAsFile(), "an unscheduled pass keeps the rigs");
}

void testResetRemovesTargetsAndSparesTheRest()
{
    ScratchDir scratch ("reset-scheduled");
    const auto root = scratch.dir;

    // Every target, in whichever shape it takes on disk.
    for (const auto* name : { "settings.json", "working-rack.json", "presets.json", "lastSession.rig",
                              "working-history.json", "restore_in_progress",
                              "working-rack.quarantine.json", "audio_settings.xml", "window.json" })
        write (root.getChildFile (name), "x");

    write (root.getChildFile ("rigs/index.json"), "[]");
    write (root.getChildFile ("rigs/a-1.rig"), "{}");
    write (root.getChildFile ("patches/p.patch"), "{}");
    write (root.getChildFile ("presets/p.preset"), "{}");
    write (root.getChildFile ("looper-sessions/take.wav"), "RIFF");
    write (root.getChildFile ("plugin-thumbnails/vst3-0123456789abcdef.jpg"), "jpg");
    write (root.getChildFile ("backgrounds/0123456789abcdef.jpg"), "jpg");
    write (root.getChildFile ("tone3000/credentials.json"), "{\"token\":\"t\"}");
    write (root.getChildFile ("WebView2-Tone3000/EBWebView/Cookies"), "c");
    write (root.getChildFile ("WebKit-Tone3000/cookies.sqlite"), "c");

    // What a reset must leave alone.
    const juce::StringArray kept { "known_plugins.xml", "plugin_folders.json", "scan_in_progress.txt", "plectrify.log",
                                   "backup-before-restore.plectrifybackup",
                                   "backup-before-reset.plectrifybackup",
                                   "backups/2026-12-19 14-02-33-123 before reset.plectrifybackup",
                                   "WebView2/Local State",
                                   "WebView2-Plugin/Local State", "crashes/crash.txt" };
    for (const auto& name : kept)
        write (root.getChildFile (name), "keep");

    check (plectrify::reset::schedule (root), "a reset can be scheduled");
    check (plectrify::reset::isScheduled (root), "a scheduled reset is visible");

    const auto outcome = plectrify::reset::performIfScheduled (root);

    check (outcome.ran, "a scheduled pass reports that it ran");
    check (outcome.leftBehind.isEmpty(), "nothing was left behind: " + outcome.leftBehind.joinIntoString (", "));
    check (! plectrify::reset::isScheduled (root), "the marker is gone after the pass");

    for (const auto& name : plectrify::reset::targets())
        check (! root.getChildFile (name).exists(), "the reset removed " + name);

    for (const auto& name : kept)
        check (root.getChildFile (name).existsAsFile(), "the reset kept " + name);

    // A second launch after a completed reset touches nothing new.
    write (root.getChildFile ("settings.json"), "{}");
    check (! plectrify::reset::performIfScheduled (root).ran, "a finished reset does not run again");
    check (root.getChildFile ("settings.json").existsAsFile(), "the next launch's settings survive");
}

void testResetCanBeCancelled()
{
    ScratchDir scratch ("reset-cancelled");
    const auto root = scratch.dir;
    write (root.getChildFile ("settings.json"), "{}");

    check (plectrify::reset::schedule (root), "a reset can be scheduled before cancelling");
    plectrify::reset::cancel (root);

    check (! plectrify::reset::performIfScheduled (root).ran, "a cancelled reset does not run");
    check (root.getChildFile ("settings.json").existsAsFile(), "a cancelled reset keeps settings.json");
}
// The lease is what stops a standalone resetting the root under a plugin.
// The case that matters is two leases in one process — a mac DAW hosting the
// VST3 and the AU holds one per bundle — because process-owned locks are
// granted trivially to the second and dropped for both when either closes.
void testLeaseIsCountedPerHandle()
{
    ScratchDir scratch ("lease");
    const auto root = scratch.dir;

    check (! plectrify::dataRootInUseElsewhere (root), "an unleased root is free");

    auto first = std::make_unique<plectrify::DataRootLease> (root);
    check (first->isHeld(), "the first lease is taken");
    check (plectrify::dataRootInUseElsewhere (root), "one lease makes the root in use");

    auto second = std::make_unique<plectrify::DataRootLease> (root);
    check (second->isHeld(), "a second lease in the same process coexists with the first");

    first.reset();
    check (plectrify::dataRootInUseElsewhere (root), "dropping one lease leaves the other counted");

    second.reset();
    check (! plectrify::dataRootInUseElsewhere (root), "the root is free once the last lease is gone");
    check (! plectrify::reset::targets().contains ("data-root.lock"), "the lock file is not a reset target");
}
} // namespace

int main()
{
    testEntryAllowList();
    testManifest();
    testRoundTrip();
    testEmptyRootIsRefused();
    testBadArchivesCostNothing();
    testHostileArchiveIsFiltered();
    testSafetyCopyNames();
    testRestoreFromItsOwnCopy();
    testSafetyCopiesAreCappedAndAdoptLegacy();
    testResetDoesNothingUnlessScheduled();
    testResetRemovesTargetsAndSparesTheRest();
    testResetCanBeCancelled();
    testLeaseIsCountedPerHandle();

    juce::File::getSpecialLocation (juce::File::tempDirectory)
        .getChildFile ("PlectrifyBackupTests")
        .deleteRecursively();

    if (failures != 0)
        return 1;

    std::cout << "Backup: all cases passed\n";
    return 0;
}
