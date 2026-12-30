import {
  CassetteTapeIcon,
  GearIcon,
  InfoIcon,
  ListNumbersIcon,
  MetronomeIcon,
  PackageIcon,
  RepeatIcon,
} from 'phosphor-svelte';
import type { ToolId } from '../../lib/engine/types';

/** One rail icon per entry. The panel body stays an explicit branch in
    ToolSidebar — each tool needs bespoke props — so adding a tool is one
    entry here plus one branch there (and a ToolId union member). */
export interface ToolDef {
  id: ToolId;
  label: string;
  icon: typeof RepeatIcon;
  /** Docked panel width (a CSS length). Each panel declares the width its
      content needs, kept as tight as its widest row allows — the panel eats
      the rack, which is the thing the player is actually looking at. In px,
      never rem: it is set as an inline style, which the build's rem rewrite
      cannot reach, and WebKit leaves a rem out of the interface zoom
      (`lib/remToPx.ts`). */
  width: string;
  /** Whether the panel offers the maximize (stage view) button. Performance
      looper earns it — its state must be readable from standing distance;
      the utility panels are read at the desk, docked. */
  canMaximize: boolean;
}

/** Performance tools, pinned to the rail's top. */
export const TOOLS: readonly ToolDef[] = [
  { id: 'looper', label: 'Looper', icon: RepeatIcon, width: '320px', canMaximize: true },
  { id: 'metronome', label: 'Metronome', icon: MetronomeIcon, width: '320px', canMaximize: true },
  // Labelled for the library, not the setlists: a set is optional, the book of
  // songs is not, and that is the surface the panel opens on. Wider than the
  // other two by the length of a song title.
  { id: 'setlist', label: 'Songs', icon: ListNumbersIcon, width: '352px', canMaximize: true },
  // No stage view: what you read from standing distance is the browser it opens.
  {
    id: 'jamtracks',
    label: 'Jam tracks',
    icon: CassetteTapeIcon,
    width: '352px',
    canMaximize: false,
  },
];

/** Set-once panels, pinned to the rail's bottom (array order is render
    order, so Settings sits bottom-most). Same panel mechanics as the tools
    above; the split is purely visual — reach-for-mid-song up top, configure-
    and-forget down where every app keeps its gear icon. */
export const UTILITY_TOOLS: readonly ToolDef[] = [
  // A little wider than Settings, whose accordion it shares: an open section's
  // row is a plugin's name over a sentence saying what it is for, beside an
  // Install button, and the sentence is what tells four reverbs apart — so it
  // wraps rather than truncates, and the width decides how many lines it takes.
  // Labelled "Packages", not "Plugins": the panel offers cabinet IRs and other
  // content alongside VST3s, and the rack's own plugin list is a different
  // thing entirely. The id stays `plugins` — it is persisted in settings.json
  // as the active tool, so renaming it would drop everyone's open panel. A box
  // rather than a plug for the same reason: a plug is a plugin, and half of
  // what this panel downloads is not one.
  { id: 'plugins', label: 'Packages', icon: PackageIcon, width: '336px', canMaximize: false },
  // The widest panel: the diagnostics report is a two-column
  // monospace table, and wrapping a device name mid-path makes it unreadable
  // in the exact situation someone opens it.
  { id: 'info', label: 'Info & stats', icon: InfoIcon, width: '480px', canMaximize: false },
  { id: 'settings', label: 'Settings', icon: GearIcon, width: '288px', canMaximize: false },
];
