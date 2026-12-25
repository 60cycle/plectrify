#include "NamPluginProcessor.h"
#include "NamPluginEditor.h"

#include "NAM/activations.h"
#include "NAM/get_dsp.h"

#include <filesystem>

namespace
{
const char* const stateMarker = "###NeuralAmpModeler###"; // iPlug2 NAM's, verbatim
constexpr double dcBlockerFrequency = 5.0;                 // upstream's kDCBlockerFrequency
constexpr double normalizedLoudnessTarget = -18.0;         // upstream's targetLoudness
constexpr double impulseResponseGain = -18.0;              // dB, upstream's _SetOutputGain

double dbToAmp (double db) { return std::pow (10.0, db / 20.0); }

/** One iPlug2 IByteChunk::PutStr field: an int32 byte count, then the bytes,
    no terminator. Little-endian, as every platform Plectrify ships on is. */
void putString (juce::MemoryOutputStream& out, const juce::String& text)
{
    const auto* utf8 = text.toRawUTF8();
    const auto length = (int) std::strlen (utf8);
    out.writeInt (length);
    out.write (utf8, (size_t) length);
}

bool getString (juce::MemoryInputStream& in, juce::String& result)
{
    if (in.getNumBytesRemaining() < 4)
        return false;
    const auto length = in.readInt();
    if (length < 0 || length > in.getNumBytesRemaining())
        return false;
    juce::MemoryBlock bytes;
    in.readIntoMemoryBlock (bytes, length);
    result = juce::String::fromUTF8 ((const char*) bytes.getData(), length);
    return true;
}

/** The WAV reduced to its format and audio, or nothing if it has no intact pair
    of those. Logic Pro leaves out the padding byte after an odd-sized 24-bit
    `data` chunk, so whatever follows it reads as garbage. */
juce::MemoryBlock withOnlyFormatAndAudio (const juce::File& file)
{
    juce::MemoryBlock source;
    if (! file.loadFileAsData (source) || source.getSize() < 12)
        return {};

    const auto* bytes = (const char*) source.getData();
    if (std::memcmp (bytes, "RIFF", 4) != 0 || std::memcmp (bytes + 8, "WAVE", 4) != 0)
        return {};

    juce::MemoryOutputStream chunks;
    auto haveFormat = false;
    for (size_t at = 12; at + 8 <= source.getSize();)
    {
        const auto size = (size_t) juce::ByteOrder::littleEndianInt (bytes + at + 4);
        if (size > source.getSize() - at - 8)
            return {};

        const auto isFormat = std::memcmp (bytes + at, "fmt ", 4) == 0;
        const auto isAudio = std::memcmp (bytes + at, "data", 4) == 0;
        if (isFormat || isAudio)
        {
            chunks.write (bytes + at, size + 8);
            chunks.writeRepeatedByte (0, size % 2);
            haveFormat = haveFormat || isFormat;
        }
        if (isAudio)
        {
            if (! haveFormat)
                return {};
            juce::MemoryOutputStream wav;
            wav.write ("RIFF", 4);
            wav.writeInt ((int) chunks.getDataSize() + 4);
            wav.write ("WAVE", 4);
            wav.write (chunks.getData(), chunks.getDataSize());
            return wav.getMemoryBlock();
        }
        at += 8 + size + size % 2;
    }
    return {};
}

/** nam::get_dsp for the cab slot. The core's WAV reader (0.6.0) refuses a file
    over a malformed chunk it has no use for, which NAM played before 0.8.0, so
    such a file gets a second try without its other chunks. */
std::unique_ptr<nam::DSP> loadCabModel (const juce::File& file, nam::dspData& data)
{
    try
    {
        // Linux only, where a path is narrow and UTF-8 already.
        return nam::get_dsp (std::filesystem::path (file.getFullPathName().toStdString()), data);
    }
    catch (const std::exception&)
    {
        const auto cleaned = file.hasFileExtension ("wav") ? withOnlyFormatAndAudio (file) : juce::MemoryBlock();
        const juce::TemporaryFile copy (".wav");
        if (cleaned.isEmpty() || ! copy.getFile().replaceWithData (cleaned.getData(), cleaned.getSize()))
            throw;

        // Report the reason the original failed, not one naming the copy.
        std::unique_ptr<nam::DSP> dsp;
        try { dsp = nam::get_dsp (std::filesystem::path (copy.getFile().getFullPathName().toStdString()), data); }
        catch (const std::exception&) {}
        if (dsp == nullptr)
            throw;
        return dsp;
    }
}
} // namespace

NamPluginProcessor::NamPluginProcessor()
    : AudioProcessor (BusesProperties()
                          .withInput ("Input", juce::AudioChannelSet::stereo(), true)
                          .withOutput ("Output", juce::AudioChannelSet::stereo(), true))
{
    nam::activations::Activation::enable_fast_tanh();

    // Upstream's EParams order, names and ranges (NeuralAmpModeler.cpp, v0.8.2),
    // after the Bypass iPlug2 exports first. The order *is* the interface: knob
    // mappings address parameters by index.
    addParameter (bypass = new juce::AudioParameterBool ({ "bypass", 1 }, "Bypass", false));
    addParameter (inputLevel = new juce::AudioParameterFloat ({ "input", 1 }, "Input",
        juce::NormalisableRange<float> (-20.0f, 20.0f, 0.1f), 0.0f, juce::AudioParameterFloatAttributes().withLabel ("dB")));
    addParameter (noiseGateThreshold = new juce::AudioParameterFloat ({ "threshold", 1 }, "Threshold",
        juce::NormalisableRange<float> (-100.0f, 0.0f, 0.1f), -80.0f, juce::AudioParameterFloatAttributes().withLabel ("dB")));
    addParameter (toneBass = new juce::AudioParameterFloat ({ "bass", 1 }, "Bass",
        juce::NormalisableRange<float> (0.0f, 10.0f, 0.1f), 5.0f));
    addParameter (toneMid = new juce::AudioParameterFloat ({ "middle", 1 }, "Middle",
        juce::NormalisableRange<float> (0.0f, 10.0f, 0.1f), 5.0f));
    addParameter (toneTreble = new juce::AudioParameterFloat ({ "treble", 1 }, "Treble",
        juce::NormalisableRange<float> (0.0f, 10.0f, 0.1f), 5.0f));
    addParameter (outputLevel = new juce::AudioParameterFloat ({ "output", 1 }, "Output",
        juce::NormalisableRange<float> (-40.0f, 40.0f, 0.1f), 0.0f, juce::AudioParameterFloatAttributes().withLabel ("dB")));
    addParameter (noiseGateActive = new juce::AudioParameterBool ({ "noiseGateActive", 1 }, "NoiseGateActive", true));
    addParameter (eqActive = new juce::AudioParameterBool ({ "toneStack", 1 }, "ToneStack", true));
    addParameter (irToggle = new juce::AudioParameterBool ({ "irToggle", 1 }, "IRToggle", true));
    addParameter (calibrateInput = new juce::AudioParameterBool ({ "calibrateInput", 1 }, "CalibrateInput", false));
    addParameter (inputCalibrationLevel = new juce::AudioParameterFloat ({ "inputCalibrationLevel", 1 }, "InputCalibrationLevel",
        juce::NormalisableRange<float> (-60.0f, 60.0f, 0.1f), 12.0f, juce::AudioParameterFloatAttributes().withLabel ("dBu")));
    addParameter (outputMode = new juce::AudioParameterChoice ({ "outputMode", 1 }, "OutputMode",
        juce::StringArray { "Raw", "Normalized", "Calibrated" }, 1));
    addParameter (slim = new juce::AudioParameterFloat ({ "slim", 1 }, "Slim",
        juce::NormalisableRange<float> (0.0f, 1.0f, 0.01f), 0.0f));

    stateParameters = { inputLevel, noiseGateThreshold, toneBass, toneMid, toneTreble, outputLevel,
                        noiseGateActive, eqActive, irToggle, calibrateInput, inputCalibrationLevel,
                        outputMode, slim };

    toneStack = std::make_unique<dsp::tone_stack::BasicNamToneStack>();
    noiseGateTrigger.AddListener (&noiseGateGain);
    noiseGateTrigger.AddListener (&noiseGateGainRight);

    startTimerHz (10);
}

NamPluginProcessor::~NamPluginProcessor()
{
    stopTimer();
}

bool NamPluginProcessor::isBusesLayoutSupported (const BusesLayout& layouts) const
{
    // Upstream's PLUG_CHANNEL_IO "1-1 1-2 2-2": mono or stereo either side,
    // but never stereo in to mono out.
    const auto in = layouts.getMainInputChannelSet();
    const auto out = layouts.getMainOutputChannelSet();
    const auto monoOrStereo = [] (const juce::AudioChannelSet& set)
    { return set == juce::AudioChannelSet::mono() || set == juce::AudioChannelSet::stereo(); };

    return monoOrStereo (in) && monoOrStereo (out) && in.size() <= out.size();
}

void NamPluginProcessor::Cabinet::reset (double sampleRate, int blockSize)
{
    for (auto* m : { main.get(), right.get() })
        if (m != nullptr)
            m->Reset (sampleRate, blockSize);
}

void NamPluginProcessor::prepareToPlay (double sampleRate, int maximumExpectedSamplesPerBlock)
{
    const auto blockSize = juce::jmax (1, maximumExpectedSamplesPerBlock);

    for (auto* buffer : { &inputBuffer, &cabInputBuffer, &modelBuffers[0], &modelBuffers[1], &cabBuffers[0], &cabBuffers[1] })
        buffer->assign ((size_t) blockSize, 0.0);

    {
        // Processing is suspended here, so the live objects are ours to touch; a
        // loader that finishes meanwhile sees the new rate under the same lock.
        const juce::ScopedLock lock (stagingLock);
        currentSampleRate = sampleRate;
        currentBlockSize = blockSize;

        for (auto* m : { model.get(), stagedModel.get() })
            if (m != nullptr)
                m->Reset (sampleRate, blockSize);

        cab.reset (sampleRate, blockSize);
        stagedCab.reset (sampleRate, blockSize);
    }

    toneStack->Reset (sampleRate, blockSize);
    lastBass = lastMid = lastTreble = -1.0f;   // force the stack to refresh
    highPass.SetParams (recursive_linear_filter::HighPassParams (sampleRate, dcBlockerFrequency));

    updateTiming();
    setLatencySamples (liveLatency);
}

double NamPluginProcessor::getTailLengthSeconds() const
{
    return liveTailSeconds;
}

void NamPluginProcessor::updateTiming()
{
    const auto cabActive = isCabActive();

    liveLatency = (model != nullptr ? model->getLatency() : 0) + (cabActive ? cab.main->getLatency() : 0);

    // Upstream's: ten cycles of the DC blocker, plus how far back the model and
    // the cab look.
    const auto history = (model != nullptr ? (double) model->GetPrewarmSamples() : 0.0)
                         + (cabActive ? (double) cab.main->GetPrewarmSamples() : 0.0);
    liveTailSeconds = 10.0 / dcBlockerFrequency + history / currentSampleRate;
}

void NamPluginProcessor::applyStaging()
{
    const juce::ScopedTryLock lock (stagingLock);
    if (! lock.isLocked())
        return;

    if ((removeModel || stagedModel != nullptr) && retiredModel == nullptr)
    {
        retiredModel = std::move (model);
        model = std::move (stagedModel);   // null when this was a removal
        removeModel = false;
    }

    if ((removeCab || stagedCab.main != nullptr) && retiredCab.main == nullptr)
    {
        retiredCab = std::move (cab);
        cab = std::move (stagedCab);
        removeCab = false;
    }
}

void NamPluginProcessor::updateGains()
{
    auto inputDb = (double) inputLevel->get();
    if (model != nullptr && model->HasInputLevel() && calibrateInput->get())
        inputDb += (double) inputCalibrationLevel->get() - model->GetInputLevel();
    inputGain = dbToAmp (inputDb);

    auto outputDb = (double) outputLevel->get();
    if (model != nullptr)
    {
        switch (outputMode->getIndex())
        {
            case 1: // Normalized
                if (model->HasLoudness())
                    outputDb += normalizedLoudnessTarget - model->GetLoudness();
                break;
            case 2: // Calibrated
                if (model->HasOutputLevel())
                    outputDb += model->GetOutputLevel() - (double) inputCalibrationLevel->get();
                break;
            default: break; // Raw
        }
    }

    // An impulse response plays at the level it had when upstream convolved it
    // itself: -18 dB, scaled by 48 kHz over the host's rate. The core already
    // compensates for file rate over host rate, so the rest is this.
    if (isCabActive() && cab.isWav)
        outputDb += impulseResponseGain + 20.0 * std::log10 (48000.0 / cab.main->getEncapsulatedSampleRate());

    outputGain = dbToAmp (outputDb);
}

void NamPluginProcessor::updateToneStack() noexcept
{
    const auto refresh = [this] (float& last, float now, const char* name)
    {
        if (juce::exactlyEqual (last, now))
            return;
        last = now;
        toneStack->SetParam (name, (double) now);
    };

    refresh (lastBass, toneBass->get(), "bass");
    refresh (lastMid, toneMid->get(), "middle");
    refresh (lastTreble, toneTreble->get(), "treble");
}

void NamPluginProcessor::processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer&)
{
    const juce::ScopedNoDenormals noDenormals;

    applyStaging();
    updateTiming();
    updateGains();
    updateToneStack();

    const auto numIn = getTotalNumInputChannels();
    const auto numOut = buffer.getNumChannels();
    const auto gateOn = noiseGateActive->get();
    const auto eqOn = eqActive->get();
    const auto cabOn = isCabActive();
    const auto modelChannels = model != nullptr ? model->NumOutputChannels() : 1;

    if (gateOn)
    {
        // Upstream's fixed gate shape; only the threshold is a parameter.
        noiseGateTrigger.SetParams (dsp::noise_gate::TriggerParams (
            0.01, (double) noiseGateThreshold->get(), 0.1, 0.005, 0.01, 0.05));
        noiseGateTrigger.SetSampleRate (currentSampleRate);
    }

    // In chunks no larger than prepareToPlay promised the model.
    for (int start = 0; start < buffer.getNumSamples(); start += currentBlockSize)
    {
        const auto frames = juce::jmin (currentBlockSize, buffer.getNumSamples() - start);
        const auto numFrames = (size_t) frames;

        // Mono in: the average of what arrives, as upstream does inside a DAW
        // (a stereo track carrying one guitar would otherwise come in 6 dB hot).
        const auto gain = inputGain / juce::jmax (1, numIn);
        for (int s = 0; s < frames; ++s)
        {
            double sum = 0.0;
            for (int c = 0; c < numIn; ++c)
                sum += (double) buffer.getSample (c, start + s);
            inputBuffer[(size_t) s] = gain * sum;
        }

        double* inputPointers[] { inputBuffer.data() };
        double* modelPointers[] { modelBuffers[0].data(), modelBuffers[1].data() };
        double* cabPointers[] { cabBuffers[0].data(), cabBuffers[1].data() };

        double** stage = inputPointers;
        if (gateOn)
            stage = noiseGateTrigger.Process (stage, 1, numFrames);

        if (model != nullptr)
            model->process (stage, modelPointers, frames);
        else
            std::copy (stage[0], stage[0] + frames, modelPointers[0]);

        // One gate, heard by the trigger before the model, closes both sides.
        double* gatedPointers[] { modelPointers[0], modelPointers[1] };
        if (gateOn)
        {
            gatedPointers[0] = noiseGateGain.Process (modelPointers, 1, numFrames)[0];
            if (modelChannels == 2)
                gatedPointers[1] = noiseGateGainRight.Process (modelPointers + 1, 1, numFrames)[0];
        }

        stage = gatedPointers;
        if (eqOn)
            stage = toneStack->Process (stage, modelChannels, frames);

        auto channels = modelChannels;
        if (cabOn)
        {
            if (cab.main->NumOutputChannels() == 2)
            {
                // A stereo cab has one input: both sides of a stereo model share it.
                double* cabInput[] { stage[0] };
                if (modelChannels == 2)
                {
                    for (size_t s = 0; s < numFrames; ++s)
                        cabInputBuffer[s] = 0.5 * (stage[0][s] + stage[1][s]);
                    cabInput[0] = cabInputBuffer.data();
                }
                cab.main->process (cabInput, cabPointers, frames);
                channels = 2;
            }
            else
            {
                cab.main->process (stage, cabPointers, frames);
                if (modelChannels == 2)
                    cab.right->process (stage + 1, cabPointers + 1, frames);
            }
            stage = cabPointers;
        }

        stage = highPass.Process (stage, (size_t) channels, numFrames);

        for (int c = 0; c < numOut; ++c)
            for (int s = 0; s < frames; ++s)
            {
                const auto sample = numOut == 1 && channels == 2 ? 0.5 * (stage[0][s] + stage[1][s])
                                                                 : stage[c % channels][s];
                buffer.setSample (c, start + s, (float) (outputGain * sample));
            }
    }
}

void NamPluginProcessor::applySlim()
{
    const juce::ScopedLock lock (stagingLock);
    const auto now = slim->get();
    if (juce::exactlyEqual (now, appliedSlim))
        return;
    appliedSlim = now;

    // Under the lock the audio thread cannot swap `model`, and the call itself
    // is safe while it plays: the core hands the smaller network over atomically.
    for (auto* m : { model.get(), stagedModel.get() })
        if (m != nullptr)
            if (auto* slimmable = m->getSlimmableModel())
                slimmable->SetSlimmableSize ((double) now);
}

void NamPluginProcessor::timerCallback()
{
    // Free what the audio thread retired — the one place it is safe to. Moved
    // out first, so the audio thread never finds the lock held by a delete.
    ResamplingNamPtr oldModel;
    Cabinet oldCab;
    {
        const juce::ScopedLock lock (stagingLock);
        oldModel = std::move (retiredModel);
        oldCab = std::move (retiredCab);
    }

    applySlim();

    if (getLatencySamples() != liveLatency.load())
        setLatencySamples (liveLatency.load());
}

// ---------------------------------------------------------------------------
// Model and cab
// ---------------------------------------------------------------------------
juce::String NamPluginProcessor::loadModel (const juce::File& file)
{
    try
    {
        // Linux only, where a path is narrow and UTF-8 already.
        auto dsp = nam::get_dsp (std::filesystem::path (file.getFullPathName().toStdString()));

        if (dsp->NumInputChannels() != 1 || dsp->NumOutputChannels() < 1 || dsp->NumOutputChannels() > 2)
            return "A model must have one input and one or two output channels.";

        ResamplingNamPtr superseded;
        {
            double sampleRate;
            int blockSize;
            {
                const juce::ScopedLock lock (stagingLock);
                sampleRate = currentSampleRate;
                blockSize = currentBlockSize;
            }

            auto staged = std::make_unique<plectrify::nam_plugin::ResamplingNam> (std::move (dsp), sampleRate);
            const auto slimNow = slim->get();
            if (auto* slimmable = staged->getSlimmableModel())
                slimmable->SetSlimmableSize ((double) slimNow);
            staged->Reset (sampleRate, blockSize);

            const juce::ScopedLock lock (stagingLock);
            if (! juce::exactlyEqual (sampleRate, currentSampleRate) || blockSize != currentBlockSize)
                staged->Reset (currentSampleRate, currentBlockSize);
            // The knob moved during the load, and applySlim may have been and gone.
            if (const auto current = slim->get(); ! juce::exactlyEqual (slimNow, current))
                if (auto* slimmable = staged->getSlimmableModel())
                    slimmable->SetSlimmableSize ((double) current);

            superseded = std::exchange (stagedModel, std::move (staged));
            removeModel = false;
        }
        const juce::ScopedLock pl (pathLock);
        modelPath = file.getFullPathName();
        modelRestoreError.clear();
        return {};
    }
    catch (const std::exception& e)
    {
        return e.what();
    }
}

juce::String NamPluginProcessor::loadCab (const juce::File& file)
{
    try
    {
        nam::dspData data;
        auto dsp = loadCabModel (file, data);

        if (dsp->NumInputChannels() != 1 || dsp->NumOutputChannels() < 1 || dsp->NumOutputChannels() > 2)
            return "A cab must have one input and one or two output channels.";

        double sampleRate;
        int blockSize;
        {
            const juce::ScopedLock lock (stagingLock);
            sampleRate = currentSampleRate;
            blockSize = currentBlockSize;
        }

        Cabinet staged;
        staged.isWav = file.hasFileExtension ("wav");
        staged.main = std::make_unique<plectrify::nam_plugin::ResamplingNam> (std::move (dsp), sampleRate);
        // From the same decoded data, so both sides match even if the file changes.
        if (staged.main->NumOutputChannels() == 1)
            staged.right = std::make_unique<plectrify::nam_plugin::ResamplingNam> (nam::get_dsp (data), sampleRate);
        staged.reset (sampleRate, blockSize);

        {
            const juce::ScopedLock lock (stagingLock);
            if (! juce::exactlyEqual (sampleRate, currentSampleRate) || blockSize != currentBlockSize)
                staged.reset (currentSampleRate, currentBlockSize);
            std::swap (stagedCab, staged);   // what was staged before is freed after the lock
            removeCab = false;
        }
        const juce::ScopedLock pl (pathLock);
        cabPath = file.getFullPathName();
        cabRestoreError.clear();
        return {};
    }
    catch (const std::exception& e)
    {
        return e.what();
    }
}

void NamPluginProcessor::clearModel()
{
    ResamplingNamPtr superseded;
    {
        const juce::ScopedLock lock (stagingLock);
        superseded = std::move (stagedModel);
        removeModel = true;
    }
    const juce::ScopedLock pl (pathLock);
    modelPath.clear();
    modelRestoreError.clear();
}

void NamPluginProcessor::clearCab()
{
    Cabinet superseded;
    {
        const juce::ScopedLock lock (stagingLock);
        std::swap (stagedCab, superseded);
        removeCab = true;
    }
    const juce::ScopedLock pl (pathLock);
    cabPath.clear();
    cabRestoreError.clear();
}

juce::String NamPluginProcessor::getModelPath() const
{
    const juce::ScopedLock pl (pathLock);
    return modelPath;
}

juce::String NamPluginProcessor::getCabPath() const
{
    const juce::ScopedLock pl (pathLock);
    return cabPath;
}

juce::String NamPluginProcessor::getRestoreError() const
{
    const juce::ScopedLock pl (pathLock);
    juce::StringArray errors { modelRestoreError, cabRestoreError };
    errors.removeEmptyStrings();
    return errors.joinIntoString ("\n");
}

// ---------------------------------------------------------------------------
// State — iPlug2 NAM's SerializeState layout, byte for byte.
// ---------------------------------------------------------------------------
void NamPluginProcessor::getStateInformation (juce::MemoryBlock& destData)
{
    juce::MemoryOutputStream out (destData, false);
    putString (out, stateMarker);
    putString (out, stateVersion);
    putString (out, getModelPath());
    putString (out, getCabPath());

    // iPlug2's SerializeParams: each parameter's plain value as a double.
    for (auto* p : stateParameters)
        out.writeDouble ((double) p->convertFrom0to1 (p->getValue()));
}

void NamPluginProcessor::setStateInformation (const void* data, int sizeInBytes)
{
    juce::MemoryInputStream in (data, (size_t) sizeInBytes, false);

    juce::String marker, version, namPath, savedCabPath;
    if (! getString (in, marker) || marker != stateMarker
        || ! getString (in, version) || ! getString (in, namPath) || ! getString (in, savedCabPath))
        return;   // not a NAM state: leave everything as it is

    for (auto* p : stateParameters)
    {
        if (in.getNumBytesRemaining() < (juce::int64) sizeof (double))
            break;   // an older layout with fewer parameters keeps the rest at default
        p->setValueNotifyingHost (p->convertTo0to1 ((float) in.readDouble()));
    }

    // A file that no longer loads leaves its slot silent but keeps its path, as
    // upstream does since 0.8.0: the file may only be missing for now, and the
    // next save must not forget which one it was.
    const auto open = [] (const juce::String& path, auto&& load) -> juce::String
    {
        if (! juce::File::isAbsolutePath (path) || ! juce::File (path).existsAsFile())
            return "File not found: " + path;
        return load (juce::File (path));
    };

    const auto modelError = namPath.isEmpty() ? juce::String()
                                              : open (namPath, [this] (const juce::File& f) { return loadModel (f); });
    if (namPath.isEmpty() || modelError.isNotEmpty())
    {
        clearModel();
        const juce::ScopedLock pl (pathLock);
        modelPath = namPath;
        modelRestoreError = modelError;
    }

    const auto cabError = savedCabPath.isEmpty() ? juce::String()
                                                 : open (savedCabPath, [this] (const juce::File& f) { return loadCab (f); });
    if (savedCabPath.isEmpty() || cabError.isNotEmpty())
    {
        clearCab();
        const juce::ScopedLock pl (pathLock);
        cabPath = savedCabPath;
        cabRestoreError = cabError;
    }
}

juce::AudioProcessorEditor* NamPluginProcessor::createEditor()
{
    return new NamPluginEditor (*this);
}

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter()
{
    return new NamPluginProcessor();
}
