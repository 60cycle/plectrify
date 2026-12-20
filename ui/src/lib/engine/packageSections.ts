import {
  groupByCategory,
  isInstallable,
  isUpdatable,
  stageForItem,
  type CataloguePackage,
  type CategoryNode,
  type InstallRunState,
  type InstallStage,
} from './catalogue';

/**
 * The Packages panel's accordion, as pure rules: which rows there are, which
 * heading each sits under, and what a heading says while it is closed.
 *
 * The panel reads like the Settings panel — a short list of headings, each
 * stating where it stands ("2 of 4", "Update"), one open at a time — so most
 * visits end at the closed list and the one section someone came for opens in
 * place.
 */

/**
 * One row of the panel: a package, and the add-ons that ride with it.
 *
 * A patch pack is a content package that names the plugin it was built for
 * (`dependsOn`). Listed on its own it was a second row saying the same thing
 * as the plugin's ("Lupex Chorus", then "Lupex Chorus patches"), and installing
 * the plugin left its patches behind. Folded, the plugin's row carries them:
 * one click installs both, one removes both, and the row says "+ patches".
 */
export interface PackageUnit {
  /** The row's identity: the plugin, or a package that stands alone. */
  lead: CataloguePackage;
  /** Content that names `lead` as its dependency, in catalogue order. */
  extras: CataloguePackage[];
}

/** Every package the row acts on, lead first. */
export function unitMembers(unit: PackageUnit): CataloguePackage[] {
  return [unit.lead, ...unit.extras];
}

/**
 * Folds each content package into the package it depends on, when that one is
 * in the catalogue too. Anything else stays a row of its own: a plugin, an IR
 * pack that needs nothing, and an add-on whose plugin the catalogue no longer
 * lists (which must not vanish just because its parent did).
 *
 * Only one level deep, which is all the catalogue has: an add-on of an add-on
 * would fold into the middle one, which is itself folded — so it stays its own
 * row rather than disappearing.
 */
export function foldPackages(items: readonly CataloguePackage[]): PackageUnit[] {
  const ids = new Set(items.map((item) => item.id));
  const isExtra = (item: CataloguePackage) =>
    item.kind === 'content' && item.dependsOn !== '' && ids.has(item.dependsOn);
  const leads = items.filter((item) => !isExtra(item));
  const leadIds = new Set(leads.map((item) => item.id));

  return leads.map((lead) => ({
    lead,
    extras: items.filter(
      (item) => isExtra(item) && item.dependsOn === lead.id && leadIds.has(item.dependsOn),
    ),
  }));
}

/** The unit a package id belongs to, as lead or as add-on. */
export function unitFor(units: readonly PackageUnit[], id: string): PackageUnit | undefined {
  return units.find((unit) => unitMembers(unit).some((item) => item.id === id));
}

/**
 * One heading of the accordion and the rows under it.
 *
 * The catalogue files everything on offer under "Effects", subdivided
 * ("Effects > Delay"), so one section per top-level heading would be a single
 * section holding the whole list. Each subdivision is a heading instead, and a
 * top-level heading's own rows (the multi-effect racks, filed under bare
 * "Effects") are a section named after it, after its subdivisions: they are
 * the rows that fit none of the headings above them. A top-level heading with
 * no subdivisions ("Amps") is simply one section.
 *
 * Deeper levels ("Effects > Delay > Tape") do not get headings of their own;
 * their rows join their second-level section, in catalogue order. Two levels of
 * accordion would be the nesting the panel exists to avoid.
 */
export interface PackageSection {
  /** Stable across catalogue refreshes: the category path, case-folded. */
  id: string;
  label: string;
  units: PackageUnit[];
}

function flatten<T>(node: CategoryNode<T>): T[] {
  return [...node.entries, ...node.children.flatMap(flatten)];
}

function sectionId(path: string[]): string {
  return path.map((segment) => segment.toLowerCase()).join('/');
}

export function packageSections(units: readonly PackageUnit[]): PackageSection[] {
  // Group the units by their lead's heading: an add-on is shown where its
  // plugin is, whatever the add-on itself is filed under.
  const tree = groupByCategory(units.map((unit) => ({ unit, category: unit.lead.category })));
  const sections: PackageSection[] = [];

  for (const root of tree) {
    for (const child of root.children) {
      sections.push({
        id: sectionId(child.path),
        label: child.category,
        units: flatten(child).map((entry) => entry.unit),
      });
    }
    if (root.entries.length > 0) {
      sections.push({
        id: sectionId(root.path),
        label: root.category,
        units: root.entries.map((entry) => entry.unit),
      });
    }
  }

  return sections;
}

/** Install stages during which a row shows a progress bar. */
const BUSY_STAGES: ReadonlySet<InstallStage> = new Set([
  'queued',
  'downloading',
  'verifying',
  'extracting',
  'installing',
]);

export function isBusyStage(stage: InstallStage): boolean {
  return BUSY_STAGES.has(stage);
}

/**
 * Where a row stands, and so the one action it offers.
 *
 * - `busy`: some member is in a run. `item` is the one to show progress for.
 * - `failed`: the last run failed on a member; the row offers Retry.
 * - `update`: a newer version of something installed is published.
 * - `install`: the lead or an add-on is missing and this platform has it.
 *   A plugin installed by itself, whose patches are not, is this: the click
 *   fetches the patches and nothing else.
 * - `installed`: nothing left to do.
 * - `unavailable`: nothing on disk and nothing to fetch for this platform.
 */
export type UnitStatus =
  | { kind: 'busy'; item: CataloguePackage; stage: InstallStage }
  | { kind: 'failed'; item: CataloguePackage }
  | { kind: 'update'; ids: string[] }
  | { kind: 'install'; ids: string[] }
  | { kind: 'installed' }
  | { kind: 'unavailable' };

export function unitStatus(unit: PackageUnit, run: InstallRunState): UnitStatus {
  const members = unitMembers(unit);

  for (const item of members) {
    const stage = stageForItem(item, run);
    if (isBusyStage(stage)) return { kind: 'busy', item, stage };
  }
  const failed = members.find((item) => run[item.id]?.stage === 'failed');
  if (failed) return { kind: 'failed', item: failed };

  // An update only counts as one once the row is otherwise complete: a plugin
  // with an update and its patches missing offers Install, which fetches the
  // patches and the update in the same click.
  const missing = members.filter(isInstallable).map((item) => item.id);
  const outdated = members.filter(isUpdatable).map((item) => item.id);
  if (missing.length > 0 && (unit.lead.installed || isInstallable(unit.lead))) {
    return { kind: 'install', ids: [...missing, ...outdated] };
  }
  if (outdated.length > 0) return { kind: 'update', ids: outdated };
  if (unit.lead.installed) return { kind: 'installed' };
  return { kind: 'unavailable' };
}

/** Ids a row's Retry re-runs: everything in it still missing or behind. */
export function unitRetryIds(unit: PackageUnit): string[] {
  return unitMembers(unit)
    .filter((item) => isInstallable(item) || isUpdatable(item))
    .map((item) => item.id);
}

/** Ids a row's Remove deletes: whatever of it is on disk. */
export function unitInstalledIds(unit: PackageUnit): string[] {
  return unitMembers(unit)
    .filter((item) => item.installed)
    .map((item) => item.id);
}

/**
 * What a closed section's heading says, most urgent first: a run in progress,
 * then an update waiting, then how much of it is installed. "3 to try" rather
 * than "0 of 3", because a row of zeroes down a fresh install reads as broken.
 */
export type SectionSummary =
  | { kind: 'busy'; percent: number | null }
  | { kind: 'update' }
  | { kind: 'count'; installed: number; total: number };

export function sectionSummary(section: PackageSection, run: InstallRunState): SectionSummary {
  const statuses = section.units.map((unit) => unitStatus(unit, run));

  const busy = statuses.find((status) => status.kind === 'busy');
  if (busy?.kind === 'busy') {
    const row = run[busy.item.id];
    const percent =
      busy.stage === 'downloading' && row && row.total > 0
        ? Math.min(100, Math.round((row.received / row.total) * 100))
        : null;
    return { kind: 'busy', percent };
  }
  if (statuses.some((status) => status.kind === 'update')) return { kind: 'update' };

  return {
    kind: 'count',
    installed: section.units.filter((unit) => unit.lead.installed).length,
    total: section.units.length,
  };
}

/** Which icon a section's heading wears. The headings are the catalogue's, so
    this matches on words rather than on fixed names, and anything it does not
    recognise wears the generic package icon. */
export type SectionIcon =
  'drive' | 'modulation' | 'delay' | 'reverb' | 'filter' | 'amp' | 'cab' | 'other';

const ICON_WORDS: [SectionIcon, RegExp][] = [
  ['drive', /drive|distortion|fuzz|overdrive|saturat/i],
  ['modulation', /modulation|chorus|flanger|phaser|tremolo/i],
  ['delay', /delay|echo/i],
  ['reverb', /reverb/i],
  ['filter', /filter|dynamic|compress|eq\b|gate/i],
  ['cab', /cab|\bir\b|impulse/i],
  ['amp', /amp|capture|model/i],
];

export function sectionIcon(label: string): SectionIcon {
  return ICON_WORDS.find(([, pattern]) => pattern.test(label))?.[0] ?? 'other';
}
