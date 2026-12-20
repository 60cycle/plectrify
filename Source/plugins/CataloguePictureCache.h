#pragma once

#include <JuceHeader.h>

#include "Catalogue.h"

#include <atomic>
#include <functional>
#include <vector>

/**
    The catalogue's pictures, on this machine: each one a package publishes
    (`CataloguePicture`), fetched once, checked against the SHA-256 the signed
    catalogue pins and kept as `catalogue-pictures/<sha256>.jpg` under the
    per-user data root.

    Named by hash, so a picture changed on the server is a new file rather than
    a stale one, the web view can serve it forever without a cache-busting
    query, and two Plectrifys on one data root (the standalone and a DAW's
    instances) writing the same picture write the same bytes. There is no
    index; what is on disk is the answer.

    The page is sent addresses, never bytes: `provideUiResource` answers
    `servedPrefix` for `isServedName` names alone, as it does for the drawer's
    pictures. Nothing here is code, and a picture is only ever decoded, but a
    file that does not match its pin or is not a JPEG of a sane size is
    discarded rather than kept.

    A cache, not the player's work: left out of backups, kept by a reset (like
    the plugin cache), and pruned to what the current catalogue names after
    each sync.

    Debug builds read `PLECTRIFY_PICTURES_DIR` — the repo's
    `packaging/pictures/` — before the network, matching by hash, so a picture
    `host-pictures` has pinned but not uploaded yet already shows. A Release
    build has no such directory and fetches every picture.

    Threading: `syncAsync` runs on one pool thread and calls back on the
    message thread; the rest is message-thread or pure. The destructor waits
    for a sync in flight, which gives up between pictures.
*/
class CataloguePictureCache
{
public:
    /** `sourceDirectory` is the Debug build's repo folder; leave it empty
        everywhere else. */
    explicit CataloguePictureCache (juce::File directory, juce::File sourceDirectory = {});
    ~CataloguePictureCache();

    /** Where the web view serves these files (`provideUiResource`). */
    static constexpr const char* servedPrefix = "catalogue-pictures/";

    /** `<64 lowercase hex>.jpg`, exactly — the only names this cache writes,
        and so the only ones the web view may serve from its folder. */
    static bool isServedName (const juce::String& fileName);

    /** The file a picture pinned by `sha256` is kept as, whether or not it is
        there yet. */
    juce::File fileFor (const juce::String& sha256) const;

    /** Whether the picture pinned by `sha256` is on disk. */
    bool has (const juce::String& sha256) const;

    /** Whether `bytes` are the picture `sha256` pins: the right hash, no
        larger than `maxBytes`, and a JPEG that decodes to a size within
        `CataloguePicture::maxSide`. Pure; pinned by Plectrify.CataloguePictures. */
    static bool accept (const juce::MemoryBlock& bytes, const juce::String& sha256);

    /** A picture past this is refused unread; the drawer's own are ~50 KB. */
    static constexpr size_t maxBytes = 2 * 1024 * 1024;

    /** How a picture's bytes are fetched. The network by default; the test
        replaces it. Called on the pool thread. Returns empty on failure. */
    using Fetch = std::function<juce::MemoryBlock (const juce::String& url)>;
    void setFetch (Fetch fetch);

    /** Brings the folder in line with `wanted`: fetches each picture it lacks
        (the source directory first, then `fetch`), keeps those that pass
        `accept`, and deletes every served-name file `wanted` does not name.
        Returns how many pictures were added. Blocking — `syncAsync` is the
        app's way in; the test calls this. `stop` is polled between pictures. */
    int syncNow (const std::vector<CataloguePicture>& wanted, const std::atomic<bool>& stop);

    /** `syncNow` on the pool thread, then `onDone` with the count added, on
        the message thread. Syncs run in submission order. */
    void syncAsync (std::vector<CataloguePicture> wanted, std::function<void (int added)> onDone);

private:
    juce::File directory, sourceDirectory;
    Fetch fetch;
    std::atomic<bool> stopping { false };
    juce::ThreadPool pool { 1 };

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (CataloguePictureCache)
};
