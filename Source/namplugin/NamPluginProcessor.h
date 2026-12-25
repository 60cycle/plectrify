#pragma once

#include <JuceHeader.h>

#include <array>
#include <atomic>
#include <memory>
#include <vector>

#include "ResamplingNam.h"
#include "ToneStack.h"
#include "dsp/NoiseGate.h"
#include "dsp/RecursiveLinearFilter.h"

/**
    Neural Amp Modeler for Linux: NAM's own DSP (NeuralAmpModelerCore and
    AudioDSPTools, at the commits NAM v0.8.2 pins) in a JUCE VST3, because the
    upstream plugin is built on iPlug2, which has no Linux target.

    It is built to be *indistinguishable from upstream to Plectrify*, and that is
    the whole design:

      - the same plugin name, "NeuralAmpModeler", which is what patches, the
        drawer and the TONE3000 slice find it by (the manufacturer is Plectrify
        and the VST3 class id is its own, so no host confuses the two);
      - the same parameters in the same order, with Bypass first exactly as
        iPlug2 exports it — so the TONE3000 knob template's indices (1 = Input
        … 6 = Output) mean the same knobs on every OS;
      - the same state layout iPlug2's SerializeState writes (marker, version,
        model path, cab path, then every parameter as a double), so
        NamStateCodec rewrites a capture into it with no second code path.

    The audio chain is upstream's, stage for stage: input gain (with optional
    input calibration) → noise-gate trigger → model (resampled to the capture's
    own rate) → gate gain → tone stack → cab → 5 Hz DC blocker → output gain
    (raw, loudness-normalized or calibrated). The input is mono; a model or a cab
    with two outputs makes everything after it stereo. The cab is a model like
    the first one: the core reads a .wav impulse response as a linear model, and
    a .nam capture of a cabinet loads there too.

    Threading. Models and cabs are loaded off the audio thread and *staged*; the
    audio thread swaps a staged object in under a try-lock and moves the one it
    replaced into a retired slot, which a message-thread timer frees — so the
    audio thread never deletes one. The same timer hands a changed Slim value to
    the model, because the core may rebuild the whole network inside that call.
    Paths are guarded by their own lock because hosts may ask for state from any
    thread.
*/
class NamPluginProcessor final : public juce::AudioProcessor,
                                 private juce::Timer
{
public:
    NamPluginProcessor();
    ~NamPluginProcessor() override;

    // --- AudioProcessor ----------------------------------------------------
    void prepareToPlay (double sampleRate, int maximumExpectedSamplesPerBlock) override;
    void releaseResources() override {}
    bool isBusesLayoutSupported (const BusesLayout& layouts) const override;
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;
    using AudioProcessor::processBlock;

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }

    const juce::String getName() const override { return "NeuralAmpModeler"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override;

    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}

    void getStateInformation (juce::MemoryBlock& destData) override;
    void setStateInformation (const void* data, int sizeInBytes) override;

    juce::AudioProcessorParameter* getBypassParameter() const override { return bypass; }

    // --- Model and cab -----------------------------------------------------
    /** Load a .nam capture. Returns an empty string on success, otherwise why
        it failed (the previous model stays). Any thread but the audio one. */
    juce::String loadModel (const juce::File& file);
    /** Load a cabinet: an impulse response (.wav) or a capture (.nam). Same
        contract as loadModel. */
    juce::String loadCab (const juce::File& file);
    void clearModel();
    void clearCab();

    juce::String getModelPath() const;
    juce::String getCabPath() const;

    /** Why the files a restored state named are not playing, one per line;
        empty when they are. The slot's path is kept either way, so saving again
        does not lose a file that is only missing for now. */
    juce::String getRestoreError() const;

    /** The parameter layout's version string, written into the state where
        iPlug2's NAM writes PLUG_VERSION_STR. It names the upstream release whose
        parameter list this one mirrors — that is what a reader of the state
        needs to know, not how this wrapper is versioned. */
    static constexpr const char* stateVersion = "0.8.2";

private:
    using ResamplingNamPtr = std::unique_ptr<plectrify::nam_plugin::ResamplingNam>;

    /** What the cab slot holds. A mono cab is loaded twice, so that a stereo
        model keeps its left and right apart through it. */
    struct Cabinet
    {
        ResamplingNamPtr main, right;
        bool isWav = false;

        void reset (double sampleRate, int blockSize);
    };

    void timerCallback() override;

    /** Apply whatever is staged, if the lock is free and the retired slots are
        empty. Audio thread only. */
    void applyStaging();
    /** Input and output gain from the parameters and the live model's
        calibration data — upstream's _SetInputGain/_SetOutputGain. */
    void updateGains();
    void updateToneStack() noexcept;
    bool isCabActive() const { return cab.main != nullptr && irToggle->get(); }
    /** Latency and tail of what is loaded now, for the timer to report. */
    void updateTiming();
    void applySlim();

    // --- Parameters, in upstream's order (Bypass first, as iPlug2 exports it).
    juce::AudioParameterBool* bypass = nullptr;
    juce::AudioParameterFloat* inputLevel = nullptr;
    juce::AudioParameterFloat* noiseGateThreshold = nullptr;
    juce::AudioParameterFloat* toneBass = nullptr;
    juce::AudioParameterFloat* toneMid = nullptr;
    juce::AudioParameterFloat* toneTreble = nullptr;
    juce::AudioParameterFloat* outputLevel = nullptr;
    juce::AudioParameterBool* noiseGateActive = nullptr;
    juce::AudioParameterBool* eqActive = nullptr;
    juce::AudioParameterBool* irToggle = nullptr;
    juce::AudioParameterBool* calibrateInput = nullptr;
    juce::AudioParameterFloat* inputCalibrationLevel = nullptr;
    juce::AudioParameterChoice* outputMode = nullptr;
    juce::AudioParameterFloat* slim = nullptr;

    /** Every serialised parameter, in state order (Bypass excluded — iPlug2
        does not count it among the plugin's own parameters either). */
    juce::Array<juce::RangedAudioParameter*> stateParameters;

    // --- DSP, owned by the audio thread once prepared.
    ResamplingNamPtr model;
    Cabinet cab;
    std::unique_ptr<dsp::tone_stack::BasicNamToneStack> toneStack;
    dsp::noise_gate::Trigger noiseGateTrigger;
    dsp::noise_gate::Gain noiseGateGain, noiseGateGainRight;
    recursive_linear_filter::HighPass highPass;

    std::vector<double> inputBuffer, cabInputBuffer;
    std::array<std::vector<double>, 2> modelBuffers, cabBuffers;

    double inputGain = 1.0, outputGain = 1.0;
    float lastBass = -1.0f, lastMid = -1.0f, lastTreble = -1.0f;

    // --- Staging between loader threads and the audio thread.
    // A mutex, not a spin lock: resetting or slimming a model under it takes
    // milliseconds. The audio thread only ever tries it.
    juce::CriticalSection stagingLock;
    ResamplingNamPtr stagedModel, retiredModel;
    Cabinet stagedCab, retiredCab;
    bool removeModel = false, removeCab = false;
    float appliedSlim = 0.0f;   // guarded by stagingLock

    mutable juce::CriticalSection pathLock;
    juce::String modelPath, cabPath, modelRestoreError, cabRestoreError;

    std::atomic<int> liveLatency { 0 };
    std::atomic<double> liveTailSeconds { 2.0 };
    double currentSampleRate = 48000.0;
    int currentBlockSize = 512;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (NamPluginProcessor)
};
