#pragma once

#include <JuceHeader.h>

/**
    Puts back the padding byte a WAV chunk of odd length must be followed by.

    Some exporters leave it out. Logic Pro does after the `data` chunk of a
    24-bit mono file with an odd number of samples, so the chunk it writes next
    (an `LGWV` overview) starts one byte early. The audio is whole and most
    readers never notice; Neural Amp Modeler played such impulse responses until
    0.8.0. Its reader has since walked every chunk before decoding and refuses a
    file whose list does not add up, so a tone downloaded earlier loses its
    cabinet: the plugin reports a failed load and plays the amp without one.

    The Linux build of the plugin is ours and retries such a file from memory
    (NamPluginProcessor.cpp). Windows and macOS ship upstream's binary, which is
    not ours to change, so the files are mended instead: a download before it is
    put in place (Tone3000Client), and what earlier versions downloaded once at
    start-up, before any rack is restored (Tone3000Service).

    WHAT A REPAIR MAY DO is deliberately small. It inserts the missing padding
    bytes and corrects the size in the RIFF header. Every byte of the original
    stays, in order, so the format and the audio are never touched and nothing
    is dropped. A file is mended only when that alone makes its chunk list read
    cleanly to the end; anything else (cut-off audio, a RIFF size past the end
    of the file, bytes that are not a chunk) is left exactly as it is. The file
    keeps its name, which patches hold inside the plugin's state.

    The rules are pure functions over bytes, covered offline by
    Plectrify.Tone3000Library. Any thread; nothing here is shared.
*/
namespace WavRepair
{
/** The file with its missing padding put in, or an empty block when it needs
    none or cannot be mended by padding alone. */
juce::MemoryBlock repaired (const juce::MemoryBlock& wav);

/** Mend one file in place. True if it was changed. False if it needed nothing,
    could not be mended or could not be written: it is then as it was. Decided
    from the chunk headers, so a file in order costs a few small reads. */
bool repairFile (const juce::File& file);

/** Mend every .wav directly inside a folder, and return how many were changed. */
int repairFolder (const juce::File& folder);
} // namespace WavRepair
