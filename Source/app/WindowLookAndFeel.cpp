#include "WindowLookAndFeel.h"

#include "PlectrifyAssets.h"

namespace
{
    /** The wordmark face — the same Chakra Petch 600 the website's logo is set
        in, so the bar's "Plectrify" and the site's are one mark. Falls back to
        the default bold sans if the embedded TTF ever fails to parse, which
        keeps the bar legible rather than blank. */
    juce::Font titleBarFont()
    {
        static const juce::Typeface::Ptr wordmark = juce::Typeface::createSystemTypefaceFor (
            PlectrifyAssets::ChakraPetchSemiBold_ttf, PlectrifyAssets::ChakraPetchSemiBold_ttfSize);

        if (wordmark != nullptr)
            return juce::Font (juce::FontOptions {}.withTypeface (wordmark).withHeight (19.0f));

        return juce::Font (juce::FontOptions { 18.0f, juce::Font::bold });
    }

    /** One theme's worth of chrome colours. The values mirror the CSS tokens in
        ui/src/app.css (--color-space/-panel or -chrome/-accent/-danger/-muted/
        -ink) so the title bar reads as the same surface as the page beneath it. */
    struct Palette
    {
        juce::uint32 space;
        juce::uint32 surface; // classic: --color-panel, the gradient's top; modern: --color-chrome-solid
        juce::uint32 accent;
        juce::uint32 danger;
        juce::uint32 muted;
        juce::uint32 ink;
        float inkK;           // --ink-k: light veils need more ink to read
        bool modern;
    };

    constexpr Palette classicDark  { 0xff020305, 0xff0f1219, 0xff00ffcc, 0xffff2a55, 0xff9ba6b5, 0xffffffff, 1.0f, false };
    // Light is not an inversion: the neon accent drops in lightness (#00ffcc is
    // 1.1:1 on white). The bar sits a step *below* the page's #eceff4 rather
    // than above it — white-on-white left the chrome with no edge, so here the
    // title bar is the darker surface the page floats on.
    constexpr Palette classicLight { 0xffd3dae4, 0xfff0f3f7, 0xff00705f, 0xffc31435, 0xff4a5566, 0xff0d1626, 1.5f, false };

    // Modern is flat: the bar is the toolbar's own opaque chrome colour, so the
    // two read as one frame, with no gradient, no mint seam and no mint border.
    constexpr Palette modernDark   { 0xff090a0d, 0xff111418, 0xff00ffcc, 0xffff3b5c, 0xffa5abb5, 0xffffffff, 1.0f, true };
    constexpr Palette modernLight  { 0xffeef0f3, 0xfff8f9fa, 0xff007a66, 0xffc31435, 0xff59606b, 0xff0b0d10, 1.5f, true };

    constexpr const Palette& paletteFor (WindowLookAndFeel::Theme theme)
    {
        if (theme.modern)
            return theme.light ? modernLight : modernDark;
        return theme.light ? classicLight : classicDark;
    }

    /** `color-mix(in srgb, ink N%, base)`: the page's veil idiom, flattened. */
    juce::Colour inkOver (const Palette& palette, juce::uint32 base, float amount)
    {
        return juce::Colour (base).interpolatedWith (juce::Colour (palette.ink),
                                                     juce::jlimit (0.0f, 1.0f, amount * palette.inkK));
    }

    class WindowControlButton final : public juce::Button
    {
    public:
        WindowControlButton (int type, const WindowLookAndFeel& owner)
            : juce::Button (buttonName (type)), buttonType (type), lookAndFeel (owner)
        {
        }

        void paintButton (juce::Graphics& graphics,
                          bool shouldDrawButtonAsHighlighted,
                          bool shouldDrawButtonAsDown) override
        {
            const auto& palette = paletteFor (lookAndFeel.getTheme());
            const bool isClose = buttonType == juce::DocumentWindow::closeButton;
            const bool isActive = shouldDrawButtonAsHighlighted || shouldDrawButtonAsDown;

            auto glyphColour = isEnabled() ? juce::Colour (palette.ink).withAlpha (0.82f)
                                           : juce::Colour (palette.muted).withAlpha (0.42f);

            if (palette.modern)
            {
                // Flat, as Windows itself draws them: a neutral veil behind
                // minimise and maximise, and close filled solid red with a
                // white cross. No mint wash and no coloured glyph.
                if (isActive && isClose)
                {
                    const auto fill = juce::Colour (palette.danger);
                    graphics.fillAll (shouldDrawButtonAsDown ? fill.darker (0.18f) : fill);
                    glyphColour = juce::Colours::white;
                }
                else if (isActive)
                {
                    graphics.setColour (juce::Colour (palette.ink).withAlpha ((shouldDrawButtonAsDown ? 0.14f : 0.08f) * palette.inkK));
                    graphics.fillAll();
                    glyphColour = juce::Colour (palette.ink);
                }
            }
            else
            {
                const auto actionColour = juce::Colour (isClose ? palette.danger : palette.accent);

                if (isActive)
                    graphics.fillAll (actionColour.withAlpha (shouldDrawButtonAsDown ? 0.28f : 0.16f));

                if (shouldDrawButtonAsHighlighted)
                    glyphColour = actionColour;
            }

            graphics.setColour (glyphColour);

            const auto bounds = getLocalBounds().toFloat();
            const auto centre = bounds.getCentre();
            constexpr float glyphSize = 12.0f;
            constexpr float lineWidth = 1.35f;
            const auto left = centre.x - glyphSize * 0.5f;
            const auto top = centre.y - glyphSize * 0.5f;

            if (buttonType == juce::DocumentWindow::minimiseButton)
            {
                graphics.drawLine (left, centre.y + 3.5f, left + glyphSize, centre.y + 3.5f, lineWidth);
                return;
            }

            if (buttonType == juce::DocumentWindow::maximiseButton)
            {
                if (getToggleState())
                {
                    graphics.drawLine (left + 3.0f, top, left + 12.0f, top, lineWidth);
                    graphics.drawLine (left + 12.0f, top, left + 12.0f, top + 9.0f, lineWidth);
                    graphics.drawRect (juce::Rectangle<float> (left, top + 3.0f, 9.0f, 9.0f), lineWidth);
                }
                else
                {
                    graphics.drawRect (juce::Rectangle<float> (left, top, glyphSize, glyphSize), lineWidth);
                }
                return;
            }

            graphics.drawLine (left + 1.0f, top + 1.0f,
                               left + glyphSize - 1.0f, top + glyphSize - 1.0f, lineWidth);
            graphics.drawLine (left + glyphSize - 1.0f, top + 1.0f,
                               left + 1.0f, top + glyphSize - 1.0f, lineWidth);
        }

    private:
        static juce::String buttonName (int type)
        {
            if (type == juce::DocumentWindow::minimiseButton) return "Minimise";
            if (type == juce::DocumentWindow::maximiseButton) return "Maximise";
            return "Close";
        }

        const int buttonType;
        const WindowLookAndFeel& lookAndFeel;

        JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (WindowControlButton)
    };
}

void WindowLookAndFeel::drawDocumentWindowTitleBar (juce::DocumentWindow& window,
                                                     juce::Graphics& graphics,
                                                     int width,
                                                     int height,
                                                     int titleSpaceX,
                                                     int titleSpaceWidth,
                                                     const juce::Image* icon,
                                                     bool)
{
    if (width <= 0 || height <= 0)
        return;

    const auto& palette = paletteFor (theme);

    if (palette.modern)
    {
        // The toolbar beneath is this same colour, so the seam between them is
        // the toolbar's own neutral divider (--toolbar-divider: ink 8% × ink-k).
        graphics.fillAll (juce::Colour (palette.surface));
        graphics.setColour (inkOver (palette, palette.surface, 0.08f));
        graphics.fillRect (0, height - 1, width, 1);
    }
    else
    {
        juce::ColourGradient background (juce::Colour (palette.surface).brighter (0.035f),
                                         0.0f, 0.0f,
                                         juce::Colour (palette.space),
                                         0.0f, (float) height,
                                         false);
        graphics.setGradientFill (background);
        graphics.fillAll();

        graphics.setColour (juce::Colour (palette.accent).withAlpha (0.34f));
        graphics.fillRect (0, height - 1, width, 1);
    }

    const auto titleFont = titleBarFont();
    const auto title = window.getName();
    const auto titleWidth = juce::GlyphArrangement::getStringWidthInt (titleFont, title);
    const auto hasIcon = icon != nullptr && icon->isValid();
    // Deliberately well inside the bar: the icon is a mark next to the name,
    // not the bar's subject, so the wordmark stays the larger of the two.
    // 16 rather than a snugger fit because the source art is 64 px square: at
    // 100 % display scaling that is an exact 4:1 reduction, where an arbitrary
    // size lands the 64-px grid between output pixels and smears the mark. On a
    // scaled display the context transform makes it 24/32 px, which has enough
    // resolution for the fit not to matter.
    const auto iconSize = juce::jmax (0, juce::jmin (16, height - 12));
    const auto iconX = juce::jmax (10, titleSpaceX);

    if (hasIcon && iconSize > 0)
    {
        graphics.setOpacity (1.0f);
        // The default (low) quality is a plain point sample — visibly ragged on
        // a 4:1 reduction of detailed art.
        graphics.setImageResamplingQuality (juce::Graphics::highResamplingQuality);
        graphics.drawImageWithin (*icon, iconX, (height - iconSize) / 2,
                                  iconSize, iconSize,
                                  juce::RectanglePlacement::centred);
    }

    const auto textX = juce::jmax (16, hasIcon ? iconX + iconSize + 9 : titleSpaceX);
    const auto availableWidth = juce::jmax (0, titleSpaceX + titleSpaceWidth - textX);
    const auto textBounds = juce::Rectangle<int> (textX, 0, availableWidth, height);

    graphics.setFont (titleFont);
    graphics.setColour (juce::Colour (palette.ink));
    graphics.drawFittedText (title,
                             textBounds.withWidth (juce::jmin (availableWidth, titleWidth + 2)),
                             juce::Justification::centredLeft, 1);
}

WindowLookAndFeel::Theme WindowLookAndFeel::Theme::fromPayload (const juce::var& payload)
{
    Theme result;
    result.light = payload["theme"].toString() == "light";
    result.modern = payload["style"].toString() == "modern";
    return result;
}

WindowLookAndFeel::Theme WindowLookAndFeel::Theme::fromSettingsFile (const juce::File& settingsFile)
{
    Theme result; // dark modern: what a fresh installation paints

    if (! settingsFile.existsAsFile())
        return result;

    const auto settings = juce::JSON::parse (settingsFile);
    if (! settings.isObject())
        return result; // unreadable: normalizeAppSettings takes the defaults too

    result.light = settings["theme"].toString() == "light";
    const auto style = settings["themeStyle"].toString();
    result.modern = style == "modern";
    return result;
}

juce::Colour WindowLookAndFeel::getWindowBackgroundColour() const
{
    return juce::Colour (paletteFor (theme).space);
}

juce::Button* WindowLookAndFeel::createDocumentWindowButton (int buttonType)
{
    return new WindowControlButton (buttonType, *this);
}

void WindowLookAndFeel::positionDocumentWindowButtons (juce::DocumentWindow&,
                                                        int titleBarX,
                                                        int titleBarY,
                                                        int titleBarWidth,
                                                        int titleBarHeight,
                                                        juce::Button* minimiseButton,
                                                        juce::Button* maximiseButton,
                                                        juce::Button* closeButton,
                                                        bool positionTitleBarButtonsOnLeft)
{
    constexpr int buttonWidth = 46;
    auto x = positionTitleBarButtonsOnLeft ? titleBarX
                                           : titleBarX + titleBarWidth - buttonWidth;
    const auto step = positionTitleBarButtonsOnLeft ? buttonWidth : -buttonWidth;

    const auto place = [&] (juce::Button* button)
    {
        if (button == nullptr)
            return;

        button->setBounds (x, titleBarY, buttonWidth, titleBarHeight);
        x += step;
    };

    place (closeButton);
    place (maximiseButton);
    place (minimiseButton);
}

void WindowLookAndFeel::drawResizableWindowBorder (juce::Graphics& graphics,
                                                    int width,
                                                    int height,
                                                    const juce::BorderSize<int>&,
                                                    juce::ResizableWindow&)
{
    const auto& palette = paletteFor (theme);

    // Modern keeps colour for fills and the one mint control; the window's
    // outline is a neutral edge a step lighter (dark) or darker (light) than
    // the page.
    graphics.setColour (palette.modern ? inkOver (palette, palette.space, 0.16f)
                                       : juce::Colour (palette.accent).withAlpha (0.58f));
    graphics.drawRect (0, 0, width, height, 1);
}
