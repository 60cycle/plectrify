#include "WavRepair.h"

namespace
{
/** A chunk as it was found: where its header starts, how long its payload says
    it is, and whether the padding byte an odd payload needs is absent. */
struct Chunk
{
    juce::int64 start = 0;
    juce::int64 size = 0;
    bool isFormat = false;
    bool isAudio = false;
    bool padMissing = false;

    bool isOdd() const { return size % 2 != 0; }
    juce::int64 payloadEnd() const { return start + 8 + size; }
};

struct Layout
{
    std::vector<Chunk> chunks;
    juce::int64 riffEnd = 0;

    bool needsPadding() const
    {
        return std::any_of (chunks.begin(), chunks.end(), [] (const Chunk& chunk) { return chunk.padMissing; });
    }
};

/** No real file comes near this many chunk headers. It bounds the work a
    crafted file can ask for: these are downloads, read at every start-up. */
constexpr int maxHeadersRead = 2048;

/** Chunk ids are four printable ASCII characters. Checked because a header read
    one byte off is mostly not, which is what tells the two readings of an odd
    chunk apart early. */
bool isChunkId (const char* id)
{
    return std::all_of (id, id + 4, [] (char c) { return c >= 0x20 && c <= 0x7e; });
}

/** The chunk list, read so that it ends exactly where the RIFF does.

    An odd chunk is taken as padded, which is what the format says. Only when
    the rest of the file cannot be read that way is it taken as unpadded, and
    the reading stands only if it then reaches the end. So a file in order comes
    back with nothing missing, a file short of padding comes back saying where,
    and anything else comes back as nothing: no header we trust, a chunk that
    runs past the end, bytes that are not chunks, or no format followed by
    audio. */
std::optional<Layout> layoutOf (juce::InputStream& wav)
{
    const auto fileSize = wav.getTotalLength();
    char header[12];

    if (fileSize < 12 || ! wav.setPosition (0) || wav.read (header, 12) != 12
        || std::memcmp (header, "RIFF", 4) != 0 || std::memcmp (header + 8, "WAVE", 4) != 0)
        return {};

    Layout layout;
    layout.riffEnd = (juce::int64) juce::ByteOrder::littleEndianInt (header + 4) + 8;

    // A size that points past the file is not a padding problem.
    if (layout.riffEnd < 12 || layout.riffEnd > fileSize)
        return {};

    const auto end = layout.riffEnd;
    auto& chunks = layout.chunks;
    auto headersRead = 0;

    for (juce::int64 at = 12; at != end;)
    {
        if (++headersRead > maxHeadersRead)
            return {};

        char raw[8];
        const auto readable = end - at >= 8 && wav.setPosition (at) && wav.read (raw, 8) == 8 && isChunkId (raw);
        const auto size = readable ? (juce::int64) juce::ByteOrder::littleEndianInt (raw + 4) : 0;

        if (readable && size <= end - at - 8)
        {
            Chunk chunk;
            chunk.start = at;
            chunk.size = size;
            chunk.isFormat = std::memcmp (raw, "fmt ", 4) == 0;
            chunk.isAudio = std::memcmp (raw, "data", 4) == 0;

            // An odd chunk that ends where the RIFF does has no room for its
            // padding: that one is missing whichever way it is read.
            chunk.padMissing = chunk.isOdd() && chunk.payloadEnd() == end;

            at = chunk.payloadEnd() + (chunk.isOdd() && ! chunk.padMissing ? 1 : 0);
            chunks.push_back (chunk);
            continue;
        }

        // A dead end. Go back to the last odd chunk still taken as padded and
        // read on from it as unpadded.
        for (;;)
        {
            if (chunks.empty())
                return {};

            auto last = chunks.back();
            chunks.pop_back();

            if (last.isOdd() && ! last.padMissing)
            {
                last.padMissing = true;
                at = last.payloadEnd();
                chunks.push_back (last);
                break;
            }
        }
    }

    const auto format = std::find_if (chunks.begin(), chunks.end(), [] (const Chunk& chunk) { return chunk.isFormat; });

    if (std::none_of (format, chunks.end(), [] (const Chunk& chunk) { return chunk.isAudio && chunk.size > 0; }))
        return {};

    return layout;
}
} // namespace

juce::MemoryBlock WavRepair::repaired (const juce::MemoryBlock& wav)
{
    juce::MemoryInputStream in (wav, false);
    const auto layout = layoutOf (in);

    if (! layout.has_value() || ! layout->needsPadding())
        return {};

    // The original, with a zero byte after each chunk that lacks one.
    juce::MemoryOutputStream out (wav.getSize() + layout->chunks.size());
    const auto* bytes = static_cast<const char*> (wav.getData());
    juce::int64 copied = 0;
    juce::int64 inserted = 0;

    for (const auto& chunk : layout->chunks)
    {
        if (! chunk.padMissing)
            continue;

        out.write (bytes + copied, (size_t) (chunk.payloadEnd() - copied));
        out.writeByte (0);
        copied = chunk.payloadEnd();
        ++inserted;
    }

    out.write (bytes + copied, wav.getSize() - (size_t) copied);

    const auto riffSize = layout->riffEnd + inserted - 8;

    if (riffSize > (juce::int64) std::numeric_limits<juce::uint32>::max())
        return {};

    auto mended = out.getMemoryBlock();
    const auto littleEndianSize = juce::ByteOrder::swapIfBigEndian ((juce::uint32) riffSize);
    mended.copyFrom (&littleEndianSize, 4, sizeof (littleEndianSize));

    // Not trusted until it reads back in order: a repair that does not leave a
    // clean file is not one to write.
    juce::MemoryInputStream check (mended, false);
    const auto after = layoutOf (check);

    if (! after.has_value() || after->needsPadding())
        return {};

    return mended;
}

bool WavRepair::repairFile (const juce::File& file)
{
    {
        juce::FileInputStream in (file);

        if (in.failedToOpen())
            return false;

        const auto layout = layoutOf (in);

        if (! layout.has_value() || ! layout->needsPadding())
            return false;
    }

    juce::MemoryBlock wav;

    if (! file.loadFileAsData (wav))
        return false;

    const auto mended = repaired (wav);

    // Through a temporary sibling, so the file is whole whatever happens: the
    // old one or the new one.
    return ! mended.isEmpty() && file.replaceWithData (mended.getData(), mended.getSize());
}

int WavRepair::repairFolder (const juce::File& folder)
{
    int changed = 0;

    for (const auto& entry : juce::RangedDirectoryIterator (folder, false, "*.wav", juce::File::findFiles))
        if (repairFile (entry.getFile()))
            ++changed;

    return changed;
}
