#include "SafetyCopies.h"

namespace plectrify::safety
{

namespace
{
    const char* const beforeWord = " before ";

    /** What follows the stamp in a name: " backup" or " before <kind>". */
    juce::String tailFor (const juce::String& kind)
    {
        return kind == backupKind ? " " + kind : beforeWord + kind;
    }

    /** Written while a restore runs, moved into the history once it has
        changed something. Dot-leading, so kindOf never takes it for a copy. */
    const char* const pendingName = ".pending.plectrifybackup";

    juce::File folderOf (const juce::File& dataRoot)
    {
        return dataRoot.getChildFile (folderName);
    }

    /** `when` shifted so that formatting it as local time reads UTC. JUCE's
        formatting is local-only; a copy's name must not jump an hour, or sort
        out of order, across a daylight-saving change. */
    juce::Time asUtc (juce::Time when)
    {
        return juce::Time (when.toMilliseconds() - (juce::int64) when.getUTCOffsetSeconds() * 1000);
    }

    /** A name for `when` that no copy has yet: two copies in one millisecond
        cannot happen through the UI, but a clock stepped backwards can land on
        an old name, and overwriting a copy is the one thing this must not do. */
    juce::File freshFile (const juce::File& folder, juce::Time when, const juce::String& kind)
    {
        auto file = folder.getChildFile (fileNameFor (when, kind));

        while (file.exists())
        {
            when = when + juce::RelativeTime::milliseconds (1);
            file = folder.getChildFile (fileNameFor (when, kind));
        }

        return file;
    }

    bool readManifest (const juce::File& archive, backup::Manifest& out)
    {
        juce::ZipFile zip (archive);
        const auto* entry = zip.getEntry (juce::String (backup::manifestEntryName));

        if (entry == nullptr)
            return false;

        const std::unique_ptr<juce::InputStream> stream (zip.createStreamForEntry (*entry));
        return stream != nullptr
            && backup::parseManifest (juce::JSON::parse (stream->readEntireStreamAsString()), out);
    }

    /** Moves the copies older builds left in the data root into the folder. */
    void adoptLegacy (const juce::File& dataRoot)
    {
        const std::pair<const char*, const char*> legacy[] {
            { legacyRestoreName, restoreKind },
            { legacyResetName,   resetKind },
        };

        for (const auto& [name, kind] : legacy)
        {
            const auto file = dataRoot.getChildFile (name);

            if (! file.existsAsFile())
                continue;

            backup::Manifest manifest;
            auto when = file.getLastModificationTime();

            if (readManifest (file, manifest))
            {
                const auto created = juce::Time::fromISO8601 (manifest.createdAt);
                if (created.toMilliseconds() > 0)
                    when = created;
            }

            const auto folder = folderOf (dataRoot);
            if (! folder.createDirectory()
                || ! file.moveFileTo (freshFile (folder, when, kind)))
                juce::Logger::writeToLog ("Safety copies: could not adopt " + file.getFullPathName());
        }
    }

    void prune (const juce::File& dataRoot)
    {
        const auto folder = folderOf (dataRoot);

        juce::StringArray names;
        for (const auto& file : folder.findChildFiles (juce::File::findFiles, false))
            names.add (file.getFileName());

        for (const auto& name : namesToPrune (names, keepCount))
            folder.getChildFile (name).deleteFile();
    }
}

//==============================================================================
bool isSafetyKind (const juce::String& kind)
{
    return kind == restoreKind || kind == resetKind;
}

juce::String fileNameFor (juce::Time when, const juce::String& kind)
{
    const auto utc = asUtc (when);
    return utc.formatted ("%Y-%m-%d %H-%M-%S")
         + "-" + juce::String (utc.getMilliseconds()).paddedLeft ('0', 3)
         + tailFor (kind) + backup::fileExtension;
}

juce::String kindOf (const juce::String& fileName)
{
    // "YYYY-MM-DD HH-MM-SS-mmm" is 23 characters; the rest says what took it.
    const auto stamp = fileName.substring (0, 23);

    if (stamp.length() != 23
        || ! stamp.containsOnly ("0123456789- ")
        || ! fileName.endsWith (backup::fileExtension))
        return {};

    const auto tail = fileName.substring (23, fileName.length() - juce::String (backup::fileExtension).length());

    for (const auto* kind : { backupKind, restoreKind, resetKind })
        if (tail == tailFor (kind))
            return kind;

    return {};
}

juce::StringArray namesToPrune (const juce::StringArray& fileNames, int keep)
{
    // Only safety copies count towards the cap: a backup the user made is
    // theirs to delete, and must not push a copy out either.
    juce::StringArray copies;
    for (const auto& name : fileNames)
        if (isSafetyKind (kindOf (name)))
            copies.add (name);

    // The stamp leads the name, so the names sort by age: newest first.
    copies.sort (false);
    std::reverse (copies.begin(), copies.end());

    juce::StringArray prune;
    for (int i = juce::jmax (0, keep); i < copies.size(); ++i)
        prune.add (copies[i]);

    return prune;
}

//==============================================================================
juce::Array<Copy> list (const juce::File& dataRoot)
{
    adoptLegacy (dataRoot);

    juce::Array<Copy> copies;

    for (const auto& file : folderOf (dataRoot).findChildFiles (juce::File::findFiles, false))
    {
        const auto kind = kindOf (file.getFileName());
        if (kind.isEmpty())
            continue;

        Copy copy;
        copy.id   = file.getFileName();
        copy.kind = kind;
        copy.file = file;

        backup::Manifest manifest;
        if (readManifest (file, manifest))
        {
            copy.createdAt = manifest.createdAt;
            copy.rigs      = manifest.rigs;
            copy.patches   = manifest.patches;
        }
        else
        {
            copy.createdAt = file.getLastModificationTime().toISO8601 (true);
        }

        copies.add (copy);
    }

    std::sort (copies.begin(), copies.end(),
               [] (const Copy& a, const Copy& b) { return a.id > b.id; });
    return copies;
}

juce::File find (const juce::File& dataRoot, const juce::String& id)
{
    // kindOf admits no separator and no dot-leading name, so a matching id is
    // always one plain file directly in the folder.
    if (kindOf (id).isEmpty())
        return {};

    const auto file = folderOf (dataRoot).getChildFile (id);
    return file.existsAsFile() ? file : juce::File();
}

backup::Result take (const juce::File& dataRoot, const juce::String& kind,
                     const juce::String& appVersion)
{
    adoptLegacy (dataRoot);

    const auto folder = folderOf (dataRoot);
    if (! folder.createDirectory())
    {
        backup::Result failed;
        failed.error = "write";
        return failed;
    }

    const auto result = backup::writeArchive (freshFile (folder, juce::Time::getCurrentTime(), kind),
                                              dataRoot, appVersion);
    if (result.ok)
        prune (dataRoot);

    return result;
}

backup::Result restore (const juce::File& source, const juce::File& dataRoot,
                        const juce::String& appVersion)
{
    adoptLegacy (dataRoot);

    const auto folder  = folderOf (dataRoot);
    const auto pending = folder.getChildFile (pendingName);
    pending.deleteFile();

    // Taken before the source is read and committed after: see the header for
    // why it cannot go straight into place.
    const auto copy = folder.createDirectory()
                        ? backup::writeArchive (pending, dataRoot, appVersion)
                        : backup::Result {};

    if (! copy.ok && copy.error != "empty")
    {
        pending.deleteFile();
        backup::Result refused;
        refused.path  = source;
        refused.error = "undoSnapshot";
        return refused;
    }

    const auto result = backup::readArchive (source, dataRoot);

    if (copy.ok)
    {
        if (result.dataRootChanged)
        {
            if (pending.moveFileTo (freshFile (folder, juce::Time::getCurrentTime(), restoreKind)))
                prune (dataRoot);
            else
                juce::Logger::writeToLog ("Safety copies: the copy taken before a restore is still at "
                                          + pending.getFullPathName());
        }
        else
        {
            pending.deleteFile();
        }
    }

    return result;
}

} // namespace plectrify::safety
