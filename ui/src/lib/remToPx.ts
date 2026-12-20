/** Every `rem` length in the page's CSS, rewritten to px at build time.

    The rack (`AppSettings.rackZoom`) and the chrome (`AppSettings.uiScale`)
    are scaled with CSS `zoom`, and WebKit — WebKitGTK on Linux, WKWebView on
    macOS — leaves `rem` lengths out of it: a rem resolves against the root
    element's font size, which no zoom below the root touches. Font sizes still
    scale there (WebKit zooms a font size on its own path), so a zoomed card
    grew its text while its knobs, gaps, paddings and radii stayed put, and the
    labels wrapped mid-word in cells that never widened. Chromium (WebView2)
    zooms rems like everything else, which is why Windows never showed it.

    The page never changes the root font size, so a rem is always 16px and the
    rewrite changes nothing at 100% on any engine; under zoom it makes WebKit
    scale every length the way Chromium already did. Media queries keep their
    rems: they are measured against the viewport, which no element zoom moves.

    This covers stylesheets only — Tailwind's output and Svelte `<style>` blocks
    both pass through Vite's PostCSS. A rem written into an inline style from
    script never reaches it, so those are written in px (`remToPx.test.ts`
    guards the source). */

/** CSS pixels per rem: the root font size, which nothing in the page sets. */
export const ROOT_FONT_PX = 16;

/** A rem number in a CSS value: not part of an identifier (`--x-2rem`), a hex
    colour or a longer word, and not inside a quoted string. */
const REM_LENGTH = /(?<![\w#.-])(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)rem\b/gi;

/** `value` with every rem length written as the same length in px. */
export function remToPx(value: string): string {
  if (!/rem/i.test(value)) return value;
  // Split on quoted strings so a `content: "2rem"` is left alone.
  return value
    .split(/("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(REM_LENGTH, (_, n: string) => `${formatPx(Number(n) * ROOT_FONT_PX)}px`),
    )
    .join('');
}

function formatPx(px: number): string {
  // Four decimals is far below a device pixel and keeps 0.58rem → 9.28px exact.
  return String(Math.round(px * 1e4) / 1e4);
}

/** The PostCSS plugin, typed structurally so the UI needs no direct PostCSS
    dependency (Vite bundles its own). */
export function remToPxPlugin() {
  return {
    postcssPlugin: 'plectrify-rem-to-px',
    Declaration(decl: { value: string }) {
      const next = remToPx(decl.value);
      if (next !== decl.value) decl.value = next;
    },
  };
}
