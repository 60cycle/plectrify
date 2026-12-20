#pragma once

#include <JuceHeader.h>

#include "ModuleLevel.h"
#include "NoiseGate.h"
#include "PassthroughProcessor.h"
#include "SpectrumTap.h"
#include "TunerDetector.h"

#include <atomic>

/**
    Fixed first node of the rack: presents the guitar as a mono signal on BOTH
    channels, so the rest of the chain (amp sims are usually mono) and the
    speakers all get the guitar.

    The guitar arrives on this node's first channel whichever jack it is
    plugged into: the graph taps its input node at the chosen pin and wires
    that one to both of ours (see RackProcessor::setInputSourceChannel), so the
    choice of jack is a connection upstream and never a channel index here.
    Channel 0 is copied onto channel 1, input gain is applied, and the tuner
    taps the pre-gain signal. The built-in noise gate comes last, after the
    meters: the IN meter shows what the gate is listening to, which is the
    only way a threshold set against that meter can mean anything, and the
    standby idle detector keeps watching the real input rather than a gate
    that has closed over it.
*/
class InputRouterProcessor final : public PassthroughProcessor
{
public:
    /** `gate` is the rack's auto-level measurement switch (see LevelCaptureGate):
        this node is where it learns whether the guitar is being played. Null in
        tests that build a router alone. */
    explicit InputRouterProcessor (std::shared_ptr<LevelCaptureGate> gate = nullptr)
        : PassthroughProcessor ("Guitar Input Router"), captureGate (gate), capture (gate) {}

    void setGainDb (float db) noexcept            { gainDb.store (juce::jlimit (-24.0f, 24.0f, db)); }
    float getGainDb() const noexcept               { return gainDb.load(); }
    void setTunerEnabled (bool enabled) noexcept   { tunerDetector.setEnabled (enabled); }
    bool isTunerEnabled() const noexcept           { return tunerDetector.isEnabled(); }
    float consumePeak() noexcept                    { return peak.consume(); }
    TunerReading getTunerReading() const            { return tunerDetector.getReading(); }
    /** The gate's controls are its own atomics; see NoiseGate. */
    NoiseGate& getNoiseGate() noexcept              { return noiseGate; }
    const NoiseGate& getNoiseGate() const noexcept  { return noiseGate; }

    /** Message thread. A second, independent tap of the same level for the
        auto-standby idle detector. consumePeak() is destructive and the status
        meter owns it, so the two must not share one meter — a single consumer
        would starve the other of every block it read first. */
    float consumeStandbyPeak() noexcept             { return standbyPeak.consume(); }

    /** Message thread. While standby holds the rig idle the tuner's analysis
        thread would be the only DSP still running, so stop feeding it. Kept
        separate from setTunerEnabled(), which is the rack's effective manual-or-
        MIDI state and must survive a standby cycle untouched. */
    void setStandby (bool shouldStandby) noexcept   { standby.store (shouldStandby); }

    /** Message thread: what the first module received while the guitar was
        played in the current level capture. */
    LevelCapture::Stats readCapture() const noexcept { return capture.read(); }

    void prepareToPlay (double rate, int) override
    {
        sampleRate = rate;
        tunerDetector.prepare (rate);
        noiseGate.prepare (rate);
    }
    void releaseResources() override               { tunerDetector.release(); }

    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override
    {
        const int numSamples = buffer.getNumSamples();
        if (buffer.getNumChannels() < 2)
            return; // mono bus: nothing to fan out

        // The tuner observes the guitar channel before gain, keeping pitch
        // detection independent from the user's monitoring level.
        if (tunerDetector.isEnabled() && ! standby.load())
            tunerDetector.pushSamples (buffer.getReadPointer (0), numSamples);

        // Copy the guitar channel onto the other channel so both carry it.
        buffer.copyFrom (1, 0, buffer, 0, 0, numSamples);

        buffer.applyGain (juce::Decibels::decibelsToGain (gainDb.load()));

        // Both channels carry the same signal after the copy and a uniform
        // gain, so one magnitude pass feeds both taps. Post-gain, so the
        // standby threshold is expressed against the same number the status
        // bar's input meter shows the user.
        const float magnitude = buffer.getMagnitude (0, 0, numSamples);
        peak.update (magnitude);
        standbyPeak.update (magnitude);

        // Auto level's "is the guitar being played" decision for this block,
        // on the same post-gain level the IN meter shows. Made here, first in
        // the render order, so every node after us in this block reads it.
        if (captureGate != nullptr)
            captureGate->markBlock (magnitude > LevelCaptureGate::playingThreshold, numSamples, sampleRate);

        // After the meters, before the first module — see the class comment.
        noiseGate.process (buffer);

        // What the chain is fed, gate and all: the reference a level-matched
        // first module is matched against.
        capture.process (buffer, numSamples);
    }

private:
    std::atomic<float> gainDb { 0.0f };
    PeakMeter peak;
    PeakMeter standbyPeak;
    std::atomic<bool> standby { false };
    TunerDetector tunerDetector;
    NoiseGate noiseGate;
    std::shared_ptr<LevelCaptureGate> captureGate;
    LevelCapture capture;
    double sampleRate = 44100.0; // audio-thread copy, set on prepare

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (InputRouterProcessor)
};

/** Fixed final stage: applies master output gain, exposes a peak meter, and
    mutes only the device-bound signal. Its controls are atomics so UI changes
    never touch the audio thread's graph topology.

    Four independent reasons can silence the output — the MIDI live tuner, a
    rig load, auto-standby and the user's own mute button — and none may clear
    another's, so each owns its own flag. The mute is a ramp
    target rather than a switch: a hard clear pops, and every reason engages
    while the amp is still ringing.

    Standby deliberately does not reuse the load mute: a rig load releases its
    mute on a 120 s watchdog, which would fire partway through a park that is
    meant to last hours. */
class OutputLevelProcessor final : public PassthroughProcessor
{
public:
    explicit OutputLevelProcessor (std::shared_ptr<LevelCaptureGate> gate = nullptr)
        : PassthroughProcessor ("Master Output"), capture (std::move (gate)) {}

    void setGainDb (float db) noexcept { gainDb.store (juce::jlimit (-24.0f, 24.0f, db)); }
    float getGainDb() const noexcept { return gainDb.load(); }
    void setTunerMute (bool shouldMute) noexcept { tunerMute.store (shouldMute); }
    void setLoadMute (bool shouldMute) noexcept { loadMute.store (shouldMute); }
    void setStandbyMute (bool shouldMute) noexcept { standbyMute.store (shouldMute); }
    /** The user's own mute button in the status bar. */
    void setUserMute (bool shouldMute) noexcept { userMute.store (shouldMute); }
    bool isUserMuted() const noexcept { return userMute.load(); }
    bool isMuted() const noexcept
    {
        return tunerMute.load() || loadMute.load() || standbyMute.load() || userMute.load();
    }
    float consumePeak() noexcept { return peak.consume(); }

    /** Message thread: what the whole chain put out, before master gain, while
        the guitar was played in the current level capture. */
    LevelCapture::Stats readCapture() const noexcept { return capture.read(); }

    /** The output limiter (see OutputLimiter). Set once, from the host's
        capabilities, before the graph is prepared: the standalone owns the
        interface and owes it a ceiling, while in a DAW the track's own
        processing comes after us and a limiter hidden in a plugin is not ours
        to add. The non-finite guard runs either way. */
    void setLimiterAvailable (bool isAvailable) noexcept { limiterAvailable.store (isAvailable); }
    bool isLimiterAvailable() const noexcept { return limiterAvailable.load(); }
    /** Message thread: the deepest reduction the limiter applied since the last
        call, in dB (0 = it did nothing). */
    float consumeLimiterReductionDb() noexcept { return limiter.consumeReductionDb(); }

    /** The live background's level and spectrum, taken from what leaves here. */
    SpectrumTap& getSpectrumTap() noexcept { return spectrum; }

    void prepareToPlay (double rate, int) override
    {
        rampStep = (float) (1.0 / juce::jmax (1.0, rate * fadeSeconds));
        snap = true;
        spectrum.prepare (rate);
        limiter.prepare (rate);
    }

    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&) override
    {
        const int numSamples = buffer.getNumSamples();
        const float gain = juce::Decibels::decibelsToGain (gainDb.load());

        capture.process (buffer, numSamples);

        const float target = isMuted() ? 0.0f : 1.0f;
        if (snap) { current = target; snap = false; }
        const float next = target > current
                             ? juce::jmin (target, current + (float) numSamples * rampStep)
                             : juce::jmax (target, current - (float) numSamples * rampStep);

        for (int ch = 0; ch < buffer.getNumChannels(); ++ch)
            buffer.applyGainRamp (ch, 0, numSamples, gain * current, gain * next);
        current = next;

        // After the fader, so the ceiling holds wherever the user has it.
        limiter.process (buffer, numSamples, limiterAvailable.load());

        // Meter what actually leaves: zero while muted, and no stale reading
        // left behind when the mute lifts.
        peak.update (buffer.getMagnitude (0, 0, numSamples));
        peak.update (buffer.getMagnitude (1, 0, numSamples));
        spectrum.push (buffer, numSamples);
    }

private:
    // Long enough to be inaudible at any block size, far shorter than the 50ms
    // MainComponent waits before tearing the chain down.
    static constexpr double fadeSeconds = 0.015;

    std::atomic<float> gainDb { 0.0f };
    std::atomic<bool> tunerMute { false };
    std::atomic<bool> loadMute { false };
    std::atomic<bool> standbyMute { false };
    std::atomic<bool> userMute { false };
    std::atomic<bool> limiterAvailable { true };
    PeakMeter peak;
    SpectrumTap spectrum;
    LevelCapture capture;
    OutputLimiter limiter;
    // Audio-thread-only ramp state; snapped to the target on prepare.
    float rampStep = 1.0f;
    float current = 1.0f;
    bool snap = true;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (OutputLevelProcessor)
};
