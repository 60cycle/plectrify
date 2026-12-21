# AGENTS.md — `ui/src/features/drawer/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## Tags, headings and favourites

**The drawer's headings are automatic; tags are the user's** (`drawerGroups.ts`,
`ui/src/lib/engine/drawerTags.ts`, `features/drawer/drawerTree.ts`). Tabs in the
lid (`AppSettings.drawerOpenBar` keeps the open one): Favourites, starred
patches and plugins mixed, there only while anything is starred (A–Z, recently
starred via `favoriteOrder`, or dragged into `favoriteCustomOrder`); TONE3000,
the patches downloaded from it (issue #139), always shown; Patches, every other
patch;
Plugins, which carries rescan and skipped. Beside them the search and a view
menu (`DrawerViewMenu`: size, that order, plugin type, tag chips, Edit tags). The row under the lid
holds the chips, off by default (`drawerTagRow`), and while filtered how many
items show, with Clear filters. A search reads one tab at a time, so the others
carry a count of their matches. The
TONE3000 card is the first card on the TONE3000 tab in every state, search
included and with no tone downloaded yet, because TONE3000 ask for a path to
their catalogue wherever their tones appear. The card can be starred too (`favoriteTone3000`, its key `tone3000:browse` in the favourite order), which puts it on Favourites as well; it carries the star and no ⋯ menu, having nothing to edit. TONE3000 patches sit under their
gear (the tab already names TONE3000), the others under My patches and
Pack · package name; plugins under
their maker. Nobody files anything, and there is no hand order. What the user adds is
tags, any number per patch or plugin, ticked in a menu on the card
(`DrawerTagMenu`), plus Favourites (issue #89), all kept in
`settings.json` (`patchTags` by patch id, `pluginTags` and `favoritePlugins` by
`pluginTagKey`, format and name, `favoritePatches` by id). They live there and not
in patch files because a pack patch is read-only and a plugin has no file of
ours, and one store is what lets Edit tags rename or delete a tag everywhere at
once. **Categories became tags without a migration**: a patch with no
`patchTags` entry answers with its old `category` (or a pack `patch.json`'s) as
its one tag, and its first tag edit writes an entry, empty included, so the
category never comes back. Nothing writes `Patch.category` any more. A plugin also carries its maker as an automatic tag (`makerTagNames`: makers with a heading), never stored. Patches likewise carry their heading as one (`patchHeadingTag`): a TONE3000 download its gear (_Pedal_, _Amp + Cab_) on the TONE3000 tab, every other patch _My patches_ or its pack's name on the Patches tab, chipped in heading order. `TagChip.auto` says which kind (`maker` | `gear` | `group`) so the chip shows its own icon and tooltip; a user tag of the same name is that chip, as with makers. A search or
a chosen chip flattens a tab into one A–Z grid. Ctrl/⌘-clicked tags combine with OR and are kept per tab,
as are the tags themselves (rename and delete act on one kind). The
patch menu on a module card uses the same `patchGroups`, so the two cannot disagree.

**Hiding a plugin** takes it out of the drawer and nothing else
(`AppSettings.hiddenPlugins`, `ui/src/lib/engine/hiddenPlugins.ts`). The gesture
is dragging a drawer plugin tile onto the Hidden plugins card in Settings, so the
drawer carries no control for it and it is on offer only while Settings is open.
The plugin tile's drag has a type of its own, which is how the card mounts its
`DropOverlay` (the same one a rack card uses for replace and swap, so a drop looks
the same everywhere) for a bare plugin and not for a patch tile, and the card commits on `dragend` rather than at
the drop: hiding removes the tile, and a drag source removed mid-gesture may never
report the end Rack is waiting for. It is a
filter on the page rather than a scan exclusion, because the scan's result is
what the engine resolves a rig's plugins against (`findKnownPlugin`): a plugin
skipped there would stop loading in every rig that uses it, while the point is
only that a drum machine stops being offered. For the same reason `ModuleDrawer`
filters its own copy and keeps the whole list for matching a patch tile to its
plugin, so a hidden plugin's patches still drag onto the rack. Entries are the
plugin's identity (name + format), not `PluginInfo.id`, which hashes the file's
path and would bring a plugin back the day it moved.

**Drawer thumbnails** (issue #26). A drawer plugin tile carries a
picture of the plugin's editor (at Small, chip-sized beside its name), and its
tooltip a large one. The engine takes it
itself the **first time the plugin's own editor is opened** (1.5 s after the
window shows, `PlectrifyEngine::openEditorFor`), never during a scan: a scan has
no crash guard around editors, a licence dialog per plugin, and nothing on
screen to read back. JUCE's `createComponentSnapshot` cannot take it — a hosted
editor draws into a native child window that JUCE's wrapper paints black over —
so `Source/rackui/NativeWindowCapture*` reads the screen per OS: `PrintWindow`
with `PW_RENDERFULLCONTENT` on Windows, `XGetImage` on Linux, and on macOS
`CGWindowListCreateImage` resolved by `dlsym` (deprecated, gone from recent
SDK headers, still in the OS, and needing no Screen Recording permission for
the process's own window) with NSView caching as the fallback. Blank captures
(`PluginThumbnailStore::looksBlank`) are discarded, and JUCE's generic
parameter panel is never captured — it looks the same for every plugin. Each
drawer plugin's picture menu (Picture… in its tile's ⋯
menu) captures the editor, lets the user choose an image file (the engine's dialog: the page names
no path) or removes the picture (issue #84). Those name a _plugin_
(`pluginId`), not a module, since the plugin need not be in the rack: a capture
from there is a one-plugin run of the batch below (`ThumbnailBatch::requested`),
so it is standalone only, ignores the crash list and takes the plugin off it on
success; inside a DAW the menu offers choose and remove alone. The same menu
in a module's ⋯ menu also sends the module's id (`moduleId`), and then the
capture is of **that module's own editor** (`captureModuleThumbnail`): the
plugin as the user has it set, not a new instance at its defaults. The editor
is opened (or raised — the capture reads the screen) and closed again if the
capture opened it. A plugin installed
from the Packages panel may arrive with a picture: a catalogue package's
`pictures` are given to the store once per plugin that has none
(`seedCataloguePictures`, recorded in `seeded.list`, so a removal sticks and a
picture of the user's own is never replaced; see _Pictures_ in
`packaging/AGENTS.md`). Pictures are
keyed by name + format like `hiddenPlugins` and scaled to fit 600×400 as JPEG.
The page is never sent their bytes: each `pluginThumbnail` event carries the
picture's size and **addresses** the web view serves (`provideUiResource`
answers `plugin-thumbnails/` for the store's own file names alone, checked by
`PluginThumbnailStore::isServedName`), stamped with the file's modification
time so a retake is fetched again. That works from the dev loop's Vite page
too, which loads them from the `juce://` origin. Settings →
**Plugin pictures** takes the missing ones, or retakes all, in one run
(`captureAllThumbnails`): each plugin is created off the graph, its editor shown
for two seconds, read back and destroyed before the next. That is the editor
crash risk a scan avoids, so it is the user's explicit act, standalone only
(`HostCapabilities::thumbnailBatch`), and guarded: a marker names the plugin on
screen, and one left by a launch that died puts that plugin on a list later
runs skip, until a capture by hand succeeds. The drawer rarely shows the stored
picture itself (`features/drawer/drawerPicture.ts`): a browser decodes an image
at its own size however small it is drawn, which with 300 plugins came to about
200 MB. The store keeps smaller copies beside each picture
(`PluginThumbnailStore::copyHeights`, made on store, or on first load for older
pictures), and each tile is a plain `loading="lazy"` image of the shortest copy
that covers its device pixels. What the browser keeps decoded after a scroll is a cache it releases
under memory pressure, so the page does not unload pictures far from view. Two heavier versions were measured first and dropped: copies made in
the page (held memory, stalled scrolling) and copies sent as data URLs (the page
held every picture's bytes whether shown or not).

**Module cards show the same picture** (issue #84) as their **cover** (#102):
full width across the top of the card, with the header laid over it on a black
scrim and the controls in a padded band below — the tone's photo wins, and the
plugin picture takes over only if the photo fails to load. One height on every
card (`COVER_HEIGHT_PX` in `features/module/cardPicture.ts`); the width is the
card's, which its controls and title decide, with a floor (`coverMinWidth`) so a
knobless card still shows a recognisable picture and a landscape capture is not
cut to its middle. A wide card crops the picture top and bottom, accepted. The
picture fades into the controls through a mask, not a gradient to the panel
colour, so it fades into a tinted card too; the header over it draws no fill,
separator or highlight, and keeps light text in both themes. It is drawn from
the shortest copy that covers the measured cover (`pictureCopyFor`); clicking it
opens the tone's page or the
plugin's editor. Whether it shows is Settings → Rack pictures first
(`AppSettings.rackPictures`): `showAll` and `hideAll` override every card,
and only at `perModule`, the default, does the card's own choice count —
`RackModule.picture`, Show or Hide in the module menu, absent = Show and only
`hide` written, saved with the card's look in rigs, sessions, host state and
patches, read through `asModulePicture`. **Drawer tiles show it too** (issue #90), patch and
plugin alike, drawn like a card's cover: the picture fills the tile, the title
and one line (a patch's plugin; a TONE3000 tone's photo and credit) on its
scrim, one box per size (`patchCoverBox`), a ⋯ menu and the star in the corner
(`TileCorner`). A patch's picture is its plugin's by name + format, under the same rule — the patch's own Picture choice,
overridden by Rack pictures — and with none the tile keeps a placeholder. There is no knob preview any more. Every picture in the
drawer is one height per size (`DRAWER_PICTURE_HEIGHTS`, `drawerPicture.ts`),
chosen by the S/M/L/XL switch in the drawer's view menu, beside the
plugin-type switch. **Small is one line per item**: every patch,
plugin and the TONE3000 card is the same one-line tile in an even grid
(`tileList` in `ModuleDrawer`, cells at least 12rem), patches with no picture and
plugins with a chip-sized one, and the ⋯ and star at the line's end in room the
title row keeps for them (`--corner-room` in `TileCorner`) rather than over the name. An override leaves those choices
untouched, so going back to Per module restores them.
