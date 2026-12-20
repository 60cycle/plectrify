#include <JuceHeader.h>

#include "CataloguePictureCache.h"

#include <iostream>

// The catalogue's pictures as this machine keeps them: the names the web view
// may serve out of their folder, what fetched bytes must be before they are
// kept, and a whole sync — fetch, repo source, prune — over a temporary folder
// with the network replaced.

namespace
{
int failures = 0;

void check (bool condition, const juce::String& what)
{
    if (! condition)
    {
        ++failures;
        std::cerr << "FAIL " << what << "\n";
    }
}

juce::MemoryBlock jpegOf (int width, int height, juce::Colour colour)
{
    juce::Image image (juce::Image::RGB, width, height, true);
    {
        juce::Graphics g (image);
        g.fillAll (colour);
        g.setColour (juce::Colours::white);
        g.drawLine (0.0f, 0.0f, (float) width, (float) height, 3.0f);
    }

    juce::MemoryOutputStream out;
    juce::JPEGImageFormat jpeg;
    jpeg.writeImageToStream (image, out);
    return out.getMemoryBlock();
}

juce::MemoryBlock pngOf (int width, int height)
{
    juce::Image image (juce::Image::RGB, width, height, true);
    juce::MemoryOutputStream out;
    juce::PNGImageFormat png;
    png.writeImageToStream (image, out);
    return out.getMemoryBlock();
}

juce::String hashOf (const juce::MemoryBlock& bytes)
{
    return sha256Hex (bytes.getData(), bytes.getSize());
}

CataloguePicture pictureOf (const juce::String& plugin, const juce::MemoryBlock& bytes)
{
    CataloguePicture picture;
    picture.plugin = plugin;
    picture.url = "https://cdn.example/" + plugin + ".jpg";
    picture.sha256 = hashOf (bytes);
    picture.width = 600;
    picture.height = 400;
    return picture;
}

void testServedNames()
{
    using C = CataloguePictureCache;
    const juce::String hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    check (C::isServedName (hash + ".jpg"), "a hash-named picture is served");
    check (! C::isServedName (hash.toUpperCase() + ".jpg"), "an upper-case hash is not a name the cache writes");
    check (! C::isServedName (hash.dropLastCharacters (1) + ".jpg"), "a short hash is not served");
    check (! C::isServedName (hash + ".png"), "only .jpg is served");
    check (! C::isServedName (hash + ".jpg.tmp"), "a temporary is not served");
    check (! C::isServedName ("../settings.json"), "nothing outside the folder is served");
    check (! C::isServedName ("../" + hash.dropLastCharacters (3) + ".jpg"), "a path is not a name");
}

void testAccept()
{
    using C = CataloguePictureCache;
    const auto jpeg = jpegOf (120, 80, juce::Colours::darkred);

    check (C::accept (jpeg, hashOf (jpeg)), "a JPEG matching its pin is accepted");
    check (! C::accept (jpeg, hashOf (jpegOf (120, 80, juce::Colours::navy))), "bytes that miss their pin are refused");
    check (! C::accept ({}, hashOf ({})), "nothing is not a picture");

    const auto png = pngOf (120, 80);
    check (! C::accept (png, hashOf (png)), "a PNG is refused even when it matches its pin");

    const auto wide = jpegOf (CataloguePicture::maxSide + 1, 8, juce::Colours::darkred);
    check (! C::accept (wide, hashOf (wide)), "a picture wider than the limit is refused");

    juce::MemoryBlock notAnImage;
    notAnImage.append ("\xff\xd8\xff not really", 15);
    check (! C::accept (notAnImage, hashOf (notAnImage)), "a JPEG header on garbage is refused");
}

void testSync()
{
    const auto root = juce::File::getSpecialLocation (juce::File::tempDirectory)
                          .getChildFile ("PlectrifyCataloguePictureTests-" + juce::String::toHexString (juce::Random::getSystemRandom().nextInt()));
    const auto cacheDir = root.getChildFile ("catalogue-pictures");
    const auto sourceDir = root.getChildFile ("pictures");

    const auto hall = jpegOf (60, 40, juce::Colours::darkred);
    const auto room = jpegOf (60, 40, juce::Colours::navy);
    const auto plate = jpegOf (60, 40, juce::Colours::darkgreen);
    const auto stale = jpegOf (60, 40, juce::Colours::orange);

    // The repo's source for one picture, in a package folder as the tooling
    // keeps them.
    sourceDir.getChildFile ("dragonfly/Dragonfly Plate Reverb.jpg").create();
    sourceDir.getChildFile ("dragonfly/Dragonfly Plate Reverb.jpg").replaceWithData (plate.getData(), plate.getSize());

    {
        CataloguePictureCache cache (cacheDir, sourceDir);

        juce::StringArray fetched;
        cache.setFetch ([&] (const juce::String& url) -> juce::MemoryBlock
        {
            fetched.add (url);
            if (url.contains ("Hall")) return hall;
            if (url.contains ("Room")) return plate;   // the server answers with the wrong picture
            return {};
        });

        // Left by an older catalogue, and something the cache never wrote.
        cacheDir.createDirectory();
        cache.fileFor (hashOf (stale)).replaceWithData (stale.getData(), stale.getSize());
        cacheDir.getChildFile ("notes.txt").replaceWithText ("mine");

        const std::vector<CataloguePicture> wanted { pictureOf ("Hall", hall), pictureOf ("Room", room),
                                                     pictureOf ("Plate", plate) };
        const std::atomic<bool> keepGoing { false };

        check (cache.syncNow (wanted, keepGoing) == 2, "a sync adds what it could fetch and verify");
        check (cache.has (hashOf (hall)), "a fetched picture is kept under its hash");
        check (cache.has (hashOf (plate)), "a picture the repo has is taken from there");
        check (! cache.has (hashOf (room)), "a picture that missed its pin is not kept");
        check (! fetched.contains (wanted[2].url), "the repo's copy spares the fetch");
        check (! cache.has (hashOf (stale)), "a picture the catalogue no longer names is pruned");
        check (cacheDir.getChildFile ("notes.txt").existsAsFile(), "a file the cache never wrote is left alone");

        fetched.clear();
        check (cache.syncNow (wanted, keepGoing) == 0, "a second sync adds nothing new");
        check (fetched == juce::StringArray { wanted[1].url }, "only the missing picture is asked for again");

        const std::atomic<bool> stop { true };
        check (cache.syncNow ({}, stop) == 0 && cache.has (hashOf (hall)),
               "a stopped sync prunes nothing");

        check (cache.syncNow ({}, keepGoing) == 0 && ! cache.has (hashOf (hall)) && ! cache.has (hashOf (plate)),
               "a catalogue with no pictures empties the cache");
    }

    root.deleteRecursively();
}
}

int main()
{
    testServedNames();
    testAccept();
    testSync();

    if (failures != 0)
        return 1;

    std::cout << "Catalogue pictures: all cases passed\n";
    return 0;
}
