// Adapted from Neural Amp Modeler v0.8.2 (NeuralAmpModeler/ResamplingNAM.h:
// GetNAMSampleRate and class ResamplingNAM), MIT License, Copyright (c) 2023
// Steven Atkinson — see THIRD_PARTY_NOTICES.md. Unchanged apart from naming the
// file and namespace; the resampler is what lets a 48 kHz capture play at
// whatever rate the host runs.
#pragma once

#include <algorithm>
#include <cmath>
#include <functional>
#include <limits>
#include <memory>
#include <stdexcept>
#include <utility>
#include <variant>

#include "NAM/dsp.h"
#include "NAM/slimmable.h"

// AudioDSPTools' resampler was lifted out of iPlug2 and still reads two of its
// constants. These are iPlug2's own values (IPlugConstants.h), defined here
// because this build has no iPlug2 to take them from.
#ifndef DEFAULT_BLOCK_SIZE
 #define DEFAULT_BLOCK_SIZE 1024
#endif
namespace iplug
{
static constexpr double PI = 3.1415926535897932384626433832795;
}

#include "dsp/ResamplingContainer/ResamplingContainer.h"

namespace plectrify::nam_plugin
{
// Some models are from when NAM did not record a sample rate; those are
// assumed to be 48 kHz, which is how almost all of them were trained.
inline double getNamSampleRate (const std::unique_ptr<nam::DSP>& model)
{
    const double assumedSampleRate = 48000.0;
    const double reported = model->GetExpectedSampleRate();
    return reported <= 0.0 ? assumedSampleRate : reported;
}

class ResamplingNam : public nam::DSP
{
public:
    ResamplingNam (std::unique_ptr<nam::DSP> encapsulated, const double expectedSampleRate)
        : nam::DSP (encapsulated->NumInputChannels(), encapsulated->NumOutputChannels(), expectedSampleRate),
          mEncapsulated (std::move (encapsulated)),
          mSupportsArbitrarySampleRate (mEncapsulated->SupportsArbitrarySampleRate()),
          mResampler (makeResampler (NumInputChannels(), NumOutputChannels(), getEncapsulatedSampleRate())),
          mBlockProcessFunc ([this] (NAM_SAMPLE** input, NAM_SAMPLE** output, int numFrames)
                             { mEncapsulated->process (input, output, numFrames); })
    {
        if (mEncapsulated->HasLoudness())
            SetLoudness (mEncapsulated->GetLoudness());
        if (mEncapsulated->HasInputLevel())
            SetInputLevel (mEncapsulated->GetInputLevel());
        if (mEncapsulated->HasOutputLevel())
            SetOutputLevel (mEncapsulated->GetOutputLevel());

        const int maxBlockSize = 2048; // conservative, as upstream
        Reset (expectedSampleRate, maxBlockSize);
    }

    void prewarm() override { mEncapsulated->prewarm(); }

    /** The encapsulated model's history length, in host-rate samples. */
    int GetPrewarmSamples() override
    {
        double samples = mEncapsulated->GetPrewarmSamples();
        if (needToResample())
            samples *= GetExpectedSampleRate() / getEncapsulatedSampleRate();
        return static_cast<int> (
            std::clamp (std::ceil (samples), 0.0, static_cast<double> (std::numeric_limits<int>::max())));
    }

    void process (NAM_SAMPLE** input, NAM_SAMPLE** output, const int numFrames) override
    {
        if (numFrames > mMaxExternalBlockSize)
            throw std::runtime_error ("More frames were provided than the max expected!");

        if (! needToResample())
            mEncapsulated->process (input, output, numFrames);
        else
            std::visit ([&] (auto& resampler) { resampler.ProcessBlock (input, output, numFrames, mBlockProcessFunc); },
                        mResampler);
    }

    int getLatency() const
    {
        if (! needToResample())
            return 0;
        return std::visit ([] (const auto& resampler) { return resampler.GetLatency(); }, mResampler);
    }

    void Reset (const double sampleRate, const int maxBlockSize) override
    {
        mExpectedSampleRate = sampleRate;
        mMaxExternalBlockSize = maxBlockSize;
        // A model that adapts converts its own coefficients to the host rate; a
        // fixed-rate one is reset at the rate of the audio it will really get.
        const double modelSampleRate = mSupportsArbitrarySampleRate ? sampleRate : getEncapsulatedSampleRate();
        int maxEncapsulatedBlockSize = maxBlockSize;
        if (needToResample())
        {
            std::visit ([&] (auto& resampler) { resampler.Reset (sampleRate, maxBlockSize); }, mResampler);
            maxEncapsulatedBlockSize =
                static_cast<int> (std::ceil (static_cast<double> (maxBlockSize) * modelSampleRate / sampleRate));
        }
        mEncapsulated->Reset (modelSampleRate, maxEncapsulatedBlockSize);
    }

    double getEncapsulatedSampleRate() const { return getNamSampleRate (mEncapsulated); }

    nam::SlimmableModel* getSlimmableModel() { return dynamic_cast<nam::SlimmableModel*> (mEncapsulated.get()); }

private:
    template <int Inputs, int Outputs>
    using ChannelResampler = dsp::ResamplingContainer<NAM_SAMPLE, Inputs, 12, Outputs>;
    using Resampler =
        std::variant<ChannelResampler<1, 1>, ChannelResampler<1, 2>, ChannelResampler<2, 1>, ChannelResampler<2, 2>>;

    static Resampler makeResampler (int inputs, int outputs, double sampleRate)
    {
        if (inputs > 2 || outputs > 2)
            throw std::runtime_error ("At most two input and output channels are supported.");
        if (inputs == 1)
        {
            if (outputs == 1)
                return Resampler (std::in_place_type<ChannelResampler<1, 1>>, sampleRate);
            return Resampler (std::in_place_type<ChannelResampler<1, 2>>, sampleRate);
        }
        if (outputs == 1)
            return Resampler (std::in_place_type<ChannelResampler<2, 1>>, sampleRate);
        return Resampler (std::in_place_type<ChannelResampler<2, 2>>, sampleRate);
    }

    bool needToResample() const
    {
        return ! mSupportsArbitrarySampleRate && GetExpectedSampleRate() != getEncapsulatedSampleRate();
    }

    std::unique_ptr<nam::DSP> mEncapsulated;
    const bool mSupportsArbitrarySampleRate;
    Resampler mResampler;
    std::function<void (NAM_SAMPLE**, NAM_SAMPLE**, int)> mBlockProcessFunc;
    int mMaxExternalBlockSize = 0;
};
} // namespace plectrify::nam_plugin
