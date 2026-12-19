#pragma once

#include <JuceHeader.h>

/**
    Draws the main Plectrify window's borderless chrome. The class is owned by the
    main window and is only used on the message thread, like the JUCE components
    whose title bar and window controls it creates.

    That chrome is Windows-only: macOS uses its native title bar, so nothing
    below is called there except getWindowBackgroundColour(), which still paints
    the frame behind the web view.

    The chrome follows the web UI's theme, both of its settings: dark or light,
    and the classic or modern style. The UI pushes `setWindowTheme` over the
    bridge whenever the user switches, and the window forwards it to setTheme().
    All four palettes mirror the CSS tokens in ui/src/app.css.
*/
class WindowLookAndFeel final : public juce::LookAndFeel_V4
{
public:
    /** The page's two theme settings, as the chrome needs them. */
    struct Theme
    {
        bool light = false;
        bool modern = true;

        bool operator== (const Theme& other) const noexcept
        {
            return light == other.light && modern == other.modern;
        }
        bool operator!= (const Theme& other) const noexcept { return ! operator== (other); }

        /** Reads a `setWindowTheme` payload: `{ theme, style }`. A payload with
            no style keeps classic, the only look the chrome had before. */
        static Theme fromPayload (const juce::var& payload);

        /** The theme the page will paint, read from its settings.json before
            the page has loaded, so the first frame of chrome is already right.
            Same reading as normalizeAppSettings: no file is a fresh install
            (modern), a file with no style predates styles (classic). */
        static Theme fromSettingsFile (const juce::File& settingsFile);
    };

    WindowLookAndFeel() = default;

    /** Paints the chrome in the given theme. Message thread only; the caller
        repaints the window afterwards. */
    void setTheme (Theme newTheme) noexcept { theme = newTheme; }

    Theme getTheme() const noexcept { return theme; }

    /** The window's own background colour for the current palette, so the frame
        behind the web view matches the title bar. */
    juce::Colour getWindowBackgroundColour() const;

    void drawDocumentWindowTitleBar (juce::DocumentWindow& window,
                                     juce::Graphics& graphics,
                                     int width,
                                     int height,
                                     int titleSpaceX,
                                     int titleSpaceWidth,
                                     const juce::Image* icon,
                                     bool drawTitleTextOnLeft) override;

    juce::Button* createDocumentWindowButton (int buttonType) override;

    void positionDocumentWindowButtons (juce::DocumentWindow& window,
                                        int titleBarX,
                                        int titleBarY,
                                        int titleBarWidth,
                                        int titleBarHeight,
                                        juce::Button* minimiseButton,
                                        juce::Button* maximiseButton,
                                        juce::Button* closeButton,
                                        bool positionTitleBarButtonsOnLeft) override;

    void drawResizableWindowBorder (juce::Graphics& graphics,
                                    int width,
                                    int height,
                                    const juce::BorderSize<int>& border,
                                    juce::ResizableWindow& window) override;

private:
    Theme theme;

    JUCE_DECLARE_NON_COPYABLE_WITH_LEAK_DETECTOR (WindowLookAndFeel)
};
