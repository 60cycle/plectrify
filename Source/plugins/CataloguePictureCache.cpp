#include "CataloguePictureCache.h"

#include <map>
#include <set>

namespace
{
    /** The same budget the catalogue's own fetch has: one attempt, short. A
        picture that does not arrive is fetched again at the next refresh. */
    constexpr int fetchTimeoutMs = 10000;

    juce::MemoryBlock fetchFromNetwork (const juce::String& url)
    {
        const auto options = juce::URL::InputStreamOptions (juce::URL::ParameterHandling::inAddress)
                                 .withConnectionTimeoutMs (fetchTimeoutMs);

        juce::MemoryBlock bytes;
        if (auto stream = juce::URL (url).createInputStream (options))
            stream->readIntoMemoryBlock (bytes, (int) (CataloguePictureCache::maxBytes + 1));
        return bytes;
    }

    /** Writes through a temporary beside the target, so another Plectrify on
        the same data root never serves half a picture. */
    bool writeAtomically (const juce::File& target, const juce::MemoryBlock& bytes)
    {
        juce::TemporaryFile temp (target);
        if (! temp.getFile().replaceWithData (bytes.getData(), bytes.getSize()))
            return false;
        return temp.overwriteTargetFileWithTemporary();
    }

    /** The Debug build's source pictures, by hash. Read once per sync, and only
        when something is missing, so a sync with everything cached touches
        nothing but the cache folder. */
    std::map<juce::String, juce::File> sourcesByHash (const juce::File& sourceDirectory)
    {
        std::map<juce::String, juce::File> found;
        if (! sourceDirectory.isDirectory())
            return found;

        for (const auto& entry : juce::RangedDirectoryIterator (sourceDirectory, true, "*.jpg",
                                                                juce::File::findFiles))
        {
            juce::MemoryBlock bytes;
            if (entry.getFile().getSize() <= (juce::int64) CataloguePictureCache::maxBytes
                && entry.getFile().loadFileAsData (bytes))
                found.emplace (sha256Hex (bytes.getData(), bytes.getSize()), entry.getFile());
        }
        return found;
    }
}

CataloguePictureCache::CataloguePictureCache (juce::File dir, juce::File sources)
    : directory (std::move (dir)), sourceDirectory (std::move (sources)), fetch (fetchFromNetwork)
{
}

CataloguePictureCache::~CataloguePictureCache()
{
    stopping = true;
    // A sync gives up between pictures, so this waits for one fetch at most.
    pool.removeAllJobs (true, fetchTimeoutMs * 2);
}

bool CataloguePictureCache::isServedName (const juce::String& fileName)
{
    if (! fileName.endsWith (".jpg"))
        return false;

    const auto hash = fileName.dropLastCharacters (4);
    return hash.length() == 64 && hash.containsOnly ("0123456789abcdef");
}

juce::File CataloguePictureCache::fileFor (const juce::String& sha256) const
{
    return directory.getChildFile (sha256 + ".jpg");
}

bool CataloguePictureCache::has (const juce::String& sha256) const
{
    return isServedName (sha256 + ".jpg") && fileFor (sha256).existsAsFile();
}

bool CataloguePictureCache::accept (const juce::MemoryBlock& bytes, const juce::String& sha256)
{
    if (bytes.isEmpty() || bytes.getSize() > maxBytes)
        return false;

    if (sha256Hex (bytes.getData(), bytes.getSize()) != sha256)
        return false;

    // A JPEG and nothing else: it is what the tooling publishes and what the
    // web view serves these as, and one decoder is less surface than all of
    // JUCE's.
    juce::JPEGImageFormat jpeg;
    juce::MemoryInputStream probe (bytes, false);
    if (! jpeg.canUnderstand (probe))
        return false;

    juce::MemoryInputStream in (bytes, false);
    const auto image = jpeg.decodeImage (in);
    return image.isValid()
        && image.getWidth() <= CataloguePicture::maxSide
        && image.getHeight() <= CataloguePicture::maxSide;
}

void CataloguePictureCache::setFetch (Fetch f)
{
    fetch = std::move (f);
}

int CataloguePictureCache::syncNow (const std::vector<CataloguePicture>& wanted, const std::atomic<bool>& stop)
{
    std::set<juce::String> keep;
    for (const auto& picture : wanted)
        keep.insert (picture.sha256 + ".jpg");

    int added = 0;
    std::optional<std::map<juce::String, juce::File>> sources;

    for (const auto& picture : wanted)
    {
        if (stop.load())
            return added;

        if (has (picture.sha256))
            continue;

        if (! sources)
            sources = sourcesByHash (sourceDirectory);

        juce::MemoryBlock bytes;
        if (const auto source = sources->find (picture.sha256); source != sources->end())
            source->second.loadFileAsData (bytes);
        else if (fetch)
            bytes = fetch (picture.url);

        if (! accept (bytes, picture.sha256))
            continue;

        if (directory.createDirectory() && writeAtomically (fileFor (picture.sha256), bytes))
            ++added;
    }

    // Only once every wanted picture has had its turn: a sync stopped half-way
    // says nothing about what the rest of the folder is for.
    if (stop.load())
        return added;

    for (const auto& entry : juce::RangedDirectoryIterator (directory, false, "*.jpg", juce::File::findFiles))
        if (isServedName (entry.getFile().getFileName()) && keep.count (entry.getFile().getFileName()) == 0)
            entry.getFile().deleteFile();

    return added;
}

void CataloguePictureCache::syncAsync (std::vector<CataloguePicture> wanted, std::function<void (int)> onDone)
{
    pool.addJob ([this, wanted = std::move (wanted), onDone = std::move (onDone)]
    {
        const auto added = syncNow (wanted, stopping);
        if (stopping.load())
            return;

        juce::MessageManager::callAsync ([onDone, added]
        {
            if (onDone)
                onDone (added);
        });
    });
}
