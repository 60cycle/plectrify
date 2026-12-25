#include <JuceHeader.h>

#include "NamStateCodec.h"
#include "WavRepair.h"

#include <iostream>

// A manual spike, deliberately *not* registered with CTest: it loads a real
// third-party VST3 into this process, which `ctest` must stay free of (plugin
// scanning in Plectrify is user-triggered, never automatic, and the offline suites
// have to run on a machine with nothing installed).
//
// It answers the one question the whole TONE3000 integration rests on, without
// a GUI session: does Neural Amp Modeler actually *accept* a state whose model
// path we rewrote, and does it load the capture at that path?
//
// The proof is in three parts:
//   1. the rewritten state is accepted by setStateInformation;
//   2. the plugin's *own* next serialisation reports the path we injected —
//      NAM only writes back what _UnserializeApplyConfig put in mNAMPath, so
//      this is the plugin agreeing, not our own bytes echoing;
//   3. processing audio through it changes the signal, which only a staged
//      model can do.
//
// It then asks the plugin about impulse responses: whether it plays a WAV whose
// odd `data` chunk lacks its padding byte (a fact about the version at hand,
// reported and not judged: 0.7 does, upstream's 0.8 does not), and that it
// plays the same file once WavRepair has mended it, which has to hold for
// every version. Both files are made here, so nothing has to be supplied.
//
// It also writes the captured states to Tests/tone3000/fixtures/*.b64 so the
// offline suite gains real-world coverage. Those are our own NAM's states
// pointing at local paths — no TONE3000 content, nothing to redistribute.
//
// Usage:
//   PlectrifyNamStateProbe <path to NeuralAmpModeler.vst3> <path to a .nam> [fixture dir]

namespace
{
int failures = 0;

void check (bool condition, const juce::String& what)
{
    std::cout << (condition ? "  ok   " : "  FAIL ") << what << "\n";

    if (! condition)
        ++failures;
}

juce::String captureState (juce::AudioPluginInstance& plugin)
{
    juce::MemoryBlock block;
    plugin.getStateInformation (block);
    return juce::Base64::toBase64 (block.getData(), block.getSize());
}

void applyState (juce::AudioPluginInstance& plugin, const juce::String& base64)
{
    juce::MemoryOutputStream raw;
    juce::Base64::convertFromBase64 (raw, base64);
    plugin.setStateInformation (raw.getData(), (int) raw.getDataSize());
}

/** Root-mean-square of one block of noise pushed through the plugin. A staged
    model changes the transfer function, so this changes; an unloaded NAM is a
    near-passthrough with fixed gain. */
double rmsThroughPlugin (juce::AudioPluginInstance& plugin)
{
    constexpr int blockSize = 512;
    constexpr int blocks = 32;

    juce::AudioBuffer<float> buffer (juce::jmax (2, plugin.getTotalNumOutputChannels()), blockSize);
    juce::MidiBuffer midi;
    juce::Random random { 12345 };
    double sum = 0.0;
    int counted = 0;

    for (int b = 0; b < blocks; ++b)
    {
        for (int ch = 0; ch < buffer.getNumChannels(); ++ch)
            for (int i = 0; i < blockSize; ++i)
                buffer.setSample (ch, i, (random.nextFloat() * 2.0f - 1.0f) * 0.25f);

        plugin.processBlock (buffer, midi);

        for (int i = 0; i < blockSize; ++i)
        {
            const auto s = (double) buffer.getSample (0, i);
            sum += s * s;
            ++counted;
        }
    }

    return counted > 0 ? std::sqrt (sum / (double) counted) : 0.0;
}

/** A 24-bit mono impulse response of an odd number of samples, written the way
    Logic Pro writes one: no padding byte behind the odd `data` chunk, and its
    overview chunk straight after. A one-pole low-pass well below unity gain, so
    a plugin that plays it is plainly quieter than one that does not. */
juce::MemoryBlock impulseResponseShortOfPadding()
{
    constexpr int numSamples = 2401;
    juce::MemoryOutputStream audio;

    for (int i = 0; i < numSamples; ++i)
    {
        const auto value = (int) std::lround (0.1 * std::pow (0.9, i) * 8388607.0);
        audio.writeByte ((char) (value & 0xff));
        audio.writeByte ((char) ((value >> 8) & 0xff));
        audio.writeByte ((char) ((value >> 16) & 0xff));
    }

    const auto audioBytes = (int) audio.getDataSize();
    constexpr int overviewBytes = 10;

    juce::MemoryOutputStream wav;
    wav.write ("RIFF", 4);
    wav.writeInt (4 + (8 + 16) + (8 + audioBytes) + (8 + overviewBytes));
    wav.write ("WAVE", 4);

    wav.write ("fmt ", 4);
    wav.writeInt (16);
    wav.writeShort (1);      // PCM
    wav.writeShort (1);      // mono
    wav.writeInt (48000);
    wav.writeInt (144000);   // bytes a second
    wav.writeShort (3);      // bytes a frame
    wav.writeShort (24);

    wav.write ("data", 4);
    wav.writeInt (audioBytes);
    wav.write (audio.getData(), audio.getDataSize());

    wav.write ("LGWV", 4);
    wav.writeInt (overviewBytes);
    wav.writeRepeatedByte ((juce::uint8) 0x80, overviewBytes);
    return wav.getMemoryBlock();
}

void writeFixture (const juce::File& dir, const juce::String& name, const juce::String& state)
{
    if (! dir.isDirectory())
        return;

    const auto file = dir.getChildFile (name + ".b64");
    file.replaceWithText (state);
    std::cout << "  wrote fixture " << file.getFullPathName() << "\n";
}
} // namespace

int main (int argc, char* argv[])
{
    juce::ScopedJuceInitialiser_GUI juceInit;

    if (argc < 3)
    {
        std::cerr << "usage: PlectrifyNamStateProbe <NeuralAmpModeler.vst3> <capture.nam> [fixture dir]\n";
        return 2;
    }

    const juce::File pluginFile { juce::String (argv[1]) };
    const juce::File captureFile { juce::String (argv[2]) };
    const juce::File fixtureDir { argc > 3 ? juce::String (argv[3]) : juce::String() };

    if (! pluginFile.exists() || ! captureFile.existsAsFile())
    {
        std::cerr << "plugin or capture not found\n";
        return 2;
    }

    juce::AudioPluginFormatManager formats;
    formats.addFormat (new juce::VST3PluginFormat());

    juce::OwnedArray<juce::PluginDescription> found;
    juce::KnownPluginList list;

    for (auto* format : formats.getFormats())
        list.scanAndAddFile (pluginFile.getFullPathName(), true, found, *format);

    if (found.isEmpty())
    {
        std::cerr << "no plugin description found in " << pluginFile.getFullPathName() << "\n";
        return 2;
    }

    juce::String error;
    auto plugin = formats.createPluginInstance (*found[0], 48000.0, 512, error);

    if (plugin == nullptr)
    {
        std::cerr << "could not instantiate: " << error << "\n";
        return 2;
    }

    std::cout << "probing " << plugin->getName() << " " << found[0]->version << "\n";
    plugin->prepareToPlay (48000.0, 512);

    const auto factory = captureState (*plugin);
    writeFixture (fixtureDir, "nam-factory", factory);

    const auto before = NamStateCodec::read (factory);
    check (before.has_value(), "the factory state is recognised as a NAM state");

    if (! before.has_value())
        return 1;

    std::cout << "  factory nam path: '" << before->namPath << "'\n";
    std::cout << "  factory ir path:  '" << before->irPath << "'\n";

    const auto dryRms = rmsThroughPlugin (*plugin);

    const auto target = captureFile.getFullPathName();
    juce::String rewritten;
    check (NamStateCodec::rewrite (factory, target, {}, rewritten) == NamStateCodec::Result::ok,
           "the factory state rewrites to the capture's path");

    applyState (*plugin, rewritten);

    // NAM stages the model asynchronously off the message thread, so give the
    // loader a moment before asking the plugin what it thinks it has.
    for (int i = 0; i < 200; ++i)
    {
        juce::MessageManager::getInstance()->runDispatchLoopUntil (10);

        if (const auto now = NamStateCodec::read (captureState (*plugin)))
            if (now->namPath == target)
                break;
    }

    const auto after = captureState (*plugin);
    writeFixture (fixtureDir, "nam-with-model", after);

    const auto reported = NamStateCodec::read (after);
    check (reported.has_value() && reported->namPath == target,
           "the plugin serialises back the path we injected");

    const auto wetRms = rmsThroughPlugin (*plugin);
    std::cout << "  rms before " << dryRms << ", after " << wetRms << "\n";
    check (std::abs (wetRms - dryRms) > 1.0e-6, "processing changed once the model was staged");

    // Growing and shrinking the field, against the real plugin rather than a
    // synthetic chunk — the case a length-preserving substitution would hide.
    const auto longer = captureFile.getParentDirectory()
                            .getChildFile (captureFile.getFileNameWithoutExtension()
                                           + "-a-considerably-longer-name.nam");
    captureFile.copyFileTo (longer);

    juce::String grown;
    check (NamStateCodec::rewrite (after, longer.getFullPathName(), {}, grown) == NamStateCodec::Result::ok,
           "the state rewrites to a longer path");
    applyState (*plugin, grown);

    for (int i = 0; i < 200; ++i)
    {
        juce::MessageManager::getInstance()->runDispatchLoopUntil (10);

        if (const auto now = NamStateCodec::read (captureState (*plugin)))
            if (now->namPath == longer.getFullPathName())
                break;
    }

    const auto grownBack = NamStateCodec::read (captureState (*plugin));
    check (grownBack.has_value() && grownBack->namPath == longer.getFullPathName(),
           "the plugin accepted the longer path");
    longer.deleteFile();

    // A new TONE3000 patch's gate and Slim (PlectrifyEngine::captureFactoryState):
    // set on an instance that never processed audio, they have to reach the
    // saved state.
    const auto find = [] (juce::AudioPluginInstance& instance, const char* name) -> juce::AudioProcessorParameter*
    {
        for (auto* parameter : instance.getParameters())
            if (parameter->getName (64) == name)
                return parameter;

        return nullptr;
    };

    juce::String freshError;
    auto fresh = formats.createPluginInstance (*found[0], 48000.0, 512, freshError);
    auto* freshGate = fresh != nullptr ? find (*fresh, "NoiseGateActive") : nullptr;
    auto* freshSlim = fresh != nullptr ? find (*fresh, "Slim") : nullptr;
    auto* gate = find (*plugin, "NoiseGateActive");
    auto* slim = find (*plugin, "Slim");

    check (freshGate != nullptr && gate != nullptr, "the plugin exports NoiseGateActive");
    check (freshSlim != nullptr && slim != nullptr, "the plugin exports Slim");

    if (freshGate != nullptr && gate != nullptr && freshSlim != nullptr && slim != nullptr)
    {
        check (gate->getValue() > 0.5f, "the gate is on by default");
        check (slim->getValue() < 0.5f, "Slim is at the small end by default");
        freshGate->setValue (0.0f);
        freshSlim->setValue (1.0f);
        applyState (*plugin, captureState (*fresh));
        juce::MessageManager::getInstance()->runDispatchLoopUntil (50);
        check (gate->getValue() < 0.5f, "a state saved with the gate off applies as off");
        check (slim->getValue() > 0.99f, "a state saved with Slim at the top applies there");
    }

    // Impulse responses: the file as an exporter wrote it, and the same file
    // mended by the code the app runs on its downloads.
    const auto scratch = juce::File::getSpecialLocation (juce::File::tempDirectory)
                             .getChildFile ("plectrify-nam-state-probe");
    scratch.deleteRecursively();
    scratch.createDirectory();

    const auto exported = impulseResponseShortOfPadding();
    const auto mended = WavRepair::repaired (exported);
    check (mended.getSize() == exported.getSize() + 1, "WavRepair mends an impulse response short of its padding");

    const auto exportedFile = scratch.getChildFile ("as-exported.wav");
    const auto mendedFile = scratch.getChildFile ("mended.wav");
    exportedFile.replaceWithData (exported.getData(), exported.getSize());
    mendedFile.replaceWithData (mended.getData(), mended.getSize());

    // The capture again with this in the cab slot, and what comes out. A load
    // that is refused never reports its path, so the wait is bounded rather
    // than for it. And the message loop is run before each pass, never skipped:
    // this is the thread a plugin's timers run on, and our Linux build lets go
    // of what it retired from one before it takes the next thing staged.
    const auto rmsWithCab = [&] (const juce::String& irPath)
    {
        juce::String state;

        if (NamStateCodec::rewrite (captureState (*plugin), target, irPath, state) != NamStateCodec::Result::ok)
            return -1.0;

        applyState (*plugin, state);

        for (int i = 0; i < 100; ++i)
        {
            juce::MessageManager::getInstance()->runDispatchLoopUntil (10);

            if (const auto now = NamStateCodec::read (captureState (*plugin)))
                if (now->namPath == target && now->irPath == irPath)
                    break;
        }

        // Once to take what was staged and let the model's history settle,
        // once to measure.
        juce::MessageManager::getInstance()->runDispatchLoopUntil (300);
        rmsThroughPlugin (*plugin);
        juce::MessageManager::getInstance()->runDispatchLoopUntil (300);
        return rmsThroughPlugin (*plugin);
    };

    const auto withoutCab = rmsWithCab ({});
    const auto withExported = rmsWithCab (exportedFile.getFullPathName());
    const auto withMended = rmsWithCab (mendedFile.getFullPathName());
    const auto withEmptySlotAgain = rmsWithCab ({});

    std::cout << "  rms without a cab " << withoutCab << ", with the file as exported " << withExported
              << ", with it mended " << withMended << ", with an empty slot again " << withEmptySlotAgain << "\n";

    const auto isHeard = [withoutCab] (double rms)
    { return withoutCab > 0.0 && rms >= 0.0 && std::abs (rms - withoutCab) > 0.05 * withoutCab; };

    std::cout << "  this plugin " << (isHeard (withExported) ? "plays" : "refuses")
              << " an impulse response short of its padding\n";

    // Reported, not judged: upstream stages a path and never unloads for an
    // empty one, in 0.7 as in 0.8, while our Linux build takes it as "clear".
    std::cout << "  a state with an empty cab slot " << (isHeard (withEmptySlotAgain) ? "keeps" : "clears")
              << " the cab that was loaded\n";

    check (isHeard (withMended), "the impulse response WavRepair mended is played");

    if (isHeard (withExported))
        check (std::abs (withMended - withExported) <= 0.01 * withExported,
               "and it sounds the same as the file as exported");

    scratch.deleteRecursively();

    plugin->releaseResources();
    plugin.reset();

    if (failures != 0)
    {
        std::cerr << "NamStateProbe: " << failures << " check(s) failed\n";
        return 1;
    }

    std::cout << "NamStateProbe: the rewrite is accepted and loaded by the real plugin\n";
    return 0;
}
