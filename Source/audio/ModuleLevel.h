#pragma once

#include <JuceHeader.h>

#include "PassthroughProcessor.h"

#include <atomic>
#include <cmath>
#include <cstdint>
#include <memory>

/**
    Shared switch for auto level's measurement (see RackProcessor's level
    capture). One instance per rack, held by every node that measures: the
    input router decides, block by block, whether the guitar is being played,
    and every LevelCapture downstream only counts blocks it said yes to.

    That decision is made once, upstream, rather than by each node looking at
    its own signal, because what is being measured is "this module while the
    guitar plays" — an amp sim's hiss and a reverb's tail are not playing, and
    a node judging by its own level would count both. The graph renders its
    nodes one after another on one thread, input router first, so the flag the
    router sets is the flag every later node of the same block reads.

    Starting a capture bumps the generation; each LevelCapture zeroes itself the
    first time it sees a new one, on the audio thread, so the message thread
    never writes a statistic the audio thread owns.
*/
struct LevelCaptureGate
{
    /** Message thread: a fresh measurement. */
    void start() noexcept
    {
        generation.fetch_add (1, std::memory_order_acq_rel);
        armed.store (true, std::memory_order_release);
    }

    /** Message thread. Leaves the statistics readable. */
    void stop() noexcept { armed.store (false, std::memory_order_release); }

    bool isArmed() const noexcept { return armed.load (std::memory_order_acquire); }

    /** Message thread: seconds of playing counted since start(), or -1 when no
        capture is armed. */
    double getPlayedSeconds() const noexcept
    {
        if (! isArmed())
            return -1.0;
        const auto rate = sampleRate.load (std::memory_order_relaxed);
        return rate > 0.0 ? (double) playedSamples.load (std::memory_order_relaxed) / rate : 0.0;
    }

    /** Audio thread, from the input router: whether this block is playing. */
    void markBlock (bool playing, int numSamples, double rate) noexcept
    {
        const auto current = generation.load (std::memory_order_acquire);
        if (current != routerGeneration)
        {
            routerGeneration = current;
            playedSamples.store (0, std::memory_order_relaxed);
        }
        sampleRate.store (rate, std::memory_order_relaxed);

        const bool counts = playing && isArmed();
        playingThisBlock.store (counts, std::memory_order_release);
        if (counts)
            playedSamples.store (playedSamples.load (std::memory_order_relaxed) + numSamples,
                                 std::memory_order_relaxed);
    }

    std::atomic<std::uint32_t> generation { 0 };
    std::atomic<bool> armed { false };
    std::atomic<bool> playingThisBlock { false };
    std::atomic<std::int64_t> playedSamples { 0 };
    std::atomic<double> sampleRate { 0.0 };
    std::uint32_t routerGeneration = 0; // audio thread only

    /** A block counts as playing when the guitar, after input gain, peaks above
        this: well over a pickup's idle hum, well under the quietest picking. */
    static constexpr float playingThreshold = 0.01f; // -40 dBFS
};

/**
    Peak and mean-square statistics of one point in the chain, gathered while
    the gate says the guitar is being played. Single writer (the audio thread),
    so each field is a plain store; the message thread reads them after the
    fact and only needs each value whole, not the three as one snapshot.
*/
class LevelCapture
{
public:
    explicit LevelCapture (std::shared_ptr<LevelCaptureGate> g) : gate (std::move (g)) {}

    /** Audio thread. */
    void process (const juce::AudioBuffer<float>& buffer, int numSamples) noexcept
    {
        if (gate == nullptr)
            return;

        const auto current = gate->generation.load (std::memory_order_acquire);
        if (current != seenGeneration)
        {
            seenGeneration = current;
            peak.store (0.0f, std::memory_order_relaxed);
            sumSquares.store (0.0, std::memory_order_relaxed);
            samples.store (0, std::memory_order_relaxed);
            generationRead.store (current, std::memory_order_release);
        }

        if (! gate->playingThisBlock.load (std::memory_order_acquire))
            return;

        const int channels = juce::jmin (2, buffer.getNumChannels());
        if (channels <= 0 || numSamples <= 0)
            return;

        float blockPeak = peak.load (std::memory_order_relaxed);
        double blockSum = 0.0;
        for (int i = 0; i < numSamples; ++i)
        {
            // The louder channel of the pair: a stereo module panned hard to
            // one side is as loud as its loud side, not half as loud.
            float frame = 0.0f;
            for (int ch = 0; ch < channels; ++ch)
                frame = juce::jmax (frame, std::abs (buffer.getReadPointer (ch)[i]));
            if (! std::isfinite (frame))
                continue;
            blockPeak = juce::jmax (blockPeak, frame);
            blockSum += (double) frame * (double) frame;
        }
        peak.store (blockPeak, std::memory_order_relaxed);
        sumSquares.store (sumSquares.load (std::memory_order_relaxed) + blockSum, std::memory_order_relaxed);
        samples.store (samples.load (std::memory_order_relaxed) + numSamples, std::memory_order_relaxed);
    }

    struct Stats
    {
        float peakDb = -100.0f;
        float rmsDb  = -100.0f;
        double seconds = 0.0;
    };

    /** Message thread. Silence (or a capture this node has not yet seen
        start) reads as -100 dB with no seconds. */
    Stats read() const noexcept
    {
        Stats stats;
        if (gate == nullptr
            || generationRead.load (std::memory_order_acquire) != gate->generation.load (std::memory_order_acquire))
            return stats;

        const auto count = samples.load (std::memory_order_relaxed);
        const auto rate = gate->sampleRate.load (std::memory_order_relaxed);
        if (count <= 0)
            return stats;

        stats.peakDb = juce::Decibels::gainToDecibels (peak.load (std::memory_order_relaxed), -100.0f);
        stats.rmsDb = juce::Decibels::gainToDecibels (
            (float) std::sqrt (sumSquares.load (std::memory_order_relaxed) / (double) count), -100.0f);
        stats.seconds = rate > 0.0 ? (double) count / rate : 0.0;
        return stats;
    }

private:
    std::shared_ptr<LevelCaptureGate> gate;
    std::atomic<float> peak { 0.0f };
    std::atomic<double> sumSquares { 0.0 };
    std::atomic<std::int64_t> samples { 0 };
    std::atomic<std::uint32_t> generationRead { 0xffffffffu };
    std::uint32_t seenGeneration = 0xffffffffu; // audio thread only
};

/**
    The level stage behind every module: one per slot, wired straight after the
    plugin (see RackProcessor::rebuildConnections), so a module's trim is part
    of the module wherever it sits — serial or in a lane — and moves with it.

    Three jobs, all real-time safe:
      - the **trim**, a gain in dB the user or auto level sets, ramped per block
        so a change never clicks. Applied only while the module is active: a
        bypassed or missing module passes its input through untouched, so
        bypass gives back the dry signal at the level it came in;
      - the **measurement** auto level reads (LevelCapture), taken *before* the
        trim, so it describes what the plugin itself puts out and a new trim
        can be worked out from it without undoing the old one;
      - the **meter** and **clip flag** the module card shows, taken after the
        trim: what the next module actually receives. Clipping means a sample
        over full scale (0 dBFS). The chain itself is floating point and does
        not distort there, but the next plugin may, and the output stage would.

    Both trim and active are atomics written by the message thread; neither is a
    topology change.
*/
class ModuleLevelProcessor final : public PassthroughProcessor
{
public:
    static constexpr float minTrimDb = -24.0f;
    static constexpr float maxTrimDb = 12.0f;

    explicit ModuleLevelProcessor (std::shared_ptr<LevelCaptureGate> gate)
        : PassthroughProcessor ("Module Level"), capture (std::move (gate)) {}

    static float clampTrimDb (float db) noexcept
    {
        return std::isfinite (db) ? juce::jlimit (minTrimDb, maxTrimDb, db) : 0.0f;
    }

    void setTrimDb (float db) noexcept     { trimDb.store (clampTrimDb (db)); }
    float getTrimDb() const noexcept       { return trimDb.load(); }
    void setActive (bool isActive) noexcept { active.store (isActive); }

    /** Message thread: the post-trim peak since the last call, linear. */
    float consumePeak() noexcept           { return peak.consume(); }
    /** Message thread: whether any sample went over full scale since the last call. */
    bool consumeClipped() noexcept         { return clipped.exchange (false); }
    LevelCapture::Stats readCapture() const noexcept { return capture.read(); }

    void prepareToPlay (double, int) override { snap = true; }

    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override
    {
        const int numSamples = buffer.getNumSamples();
        capture.process (buffer, numSamples);

        const float target = active.load() ? juce::Decibels::decibelsToGain (trimDb.load()) : 1.0f;
        if (snap)
        {
            current = target;
            snap = false;
        }
        for (int ch = 0; ch < buffer.getNumChannels(); ++ch)
            buffer.applyGainRamp (ch, 0, numSamples, current, target);
        current = target;

        float blockPeak = 0.0f;
        for (int ch = 0; ch < juce::jmin (2, buffer.getNumChannels()); ++ch)
            blockPeak = juce::jmax (blockPeak, buffer.getMagnitude (ch, 0, numSamples));
        peak.update (blockPeak);
        if (blockPeak > 1.0f)
            clipped.store (true);
    }

private:
    std::atomic<float> trimDb { 0.0f };
    std::atomic<bool> active { true };
    std::atomic<bool> clipped { false };
    PeakMeter peak;
    LevelCapture capture;
    // Audio-thread-only ramp state; snapped to the target on prepare.
    float current = 1.0f;
    bool snap = true;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (ModuleLevelProcessor)
};

/**
    The output's safety net, last thing before the interface: replaces any
    sample that is not a finite number with silence, then holds the peak under
    a ceiling of -1 dBFS.

    No lookahead, so it adds no latency — the attack is instant (the gain for a
    sample is never more than that sample allows) and only the release is
    smoothed. That is a brickwall, audible only when something is already far
    too hot, and under the ceiling it does nothing at all. The reduction it
    applied is reported so the status bar can say it is working.

    Audio-thread state only, apart from the reporting atomic.
*/
class OutputLimiter
{
public:
    static constexpr float ceiling = 0.891f;       // -1 dBFS
    static constexpr double releaseSeconds = 0.15;

    void prepare (double rate) noexcept
    {
        releaseCoeff = (float) (1.0 - std::exp (-1.0 / (juce::jmax (1.0, rate) * releaseSeconds)));
        envelope = 1.0f;
    }

    /** Audio thread. `limit` false runs only the non-finite guard. */
    void process (juce::AudioBuffer<float>& buffer, int numSamples, bool limit) noexcept
    {
        const int channels = juce::jmin (2, buffer.getNumChannels());
        if (channels <= 0)
            return;

        float* left = buffer.getWritePointer (0);
        float* right = channels > 1 ? buffer.getWritePointer (1) : nullptr;
        float lowest = 1.0f;

        for (int i = 0; i < numSamples; ++i)
        {
            if (! std::isfinite (left[i]))
                left[i] = 0.0f;
            if (right != nullptr && ! std::isfinite (right[i]))
                right[i] = 0.0f;

            if (! limit)
                continue;

            // Linked: both channels get the same gain, so the image never moves.
            const float level = juce::jmax (std::abs (left[i]), right != nullptr ? std::abs (right[i]) : 0.0f);
            const float allowed = level > ceiling ? ceiling / level : 1.0f;
            envelope += (1.0f - envelope) * releaseCoeff;
            envelope = juce::jmin (envelope, allowed);
            left[i] *= envelope;
            if (right != nullptr)
                right[i] *= envelope;
            lowest = juce::jmin (lowest, envelope);
        }

        if (! limit)
            envelope = 1.0f;

        // Max-hold of the deepest reduction since the last read.
        auto held = lowestGain.load (std::memory_order_relaxed);
        while (lowest < held && ! lowestGain.compare_exchange_weak (held, lowest, std::memory_order_relaxed)) {}
    }

    /** Message thread: the deepest gain reduction since the last call, in dB
        (0 when the limiter did nothing, negative while it held the peak). */
    float consumeReductionDb() noexcept
    {
        return juce::Decibels::gainToDecibels (lowestGain.exchange (1.0f), -100.0f);
    }

private:
    float releaseCoeff = 0.001f;
    float envelope = 1.0f;
    std::atomic<float> lowestGain { 1.0f };
};
