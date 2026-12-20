import { describe, expect, it } from 'vitest';
import type { CataloguePackage, InstallRunState } from './catalogue';
import {
  foldPackages,
  packageSections,
  sectionIcon,
  sectionSummary,
  unitFor,
  unitInstalledIds,
  unitRetryIds,
  unitStatus,
} from './packageSections';

function item(id: string, overrides: Partial<CataloguePackage> = {}): CataloguePackage {
  return {
    id,
    kind: 'plugin',
    category: ['Effects'],
    tags: [],
    name: id,
    purpose: '',
    version: '1.0',
    licenseId: 'MIT',
    licenseUrl: '',
    projectUrl: '',
    downloadBytes: 1000,
    selfHosted: false,
    installed: false,
    installedVersion: '',
    updateAvailable: false,
    available: true,
    unlisted: false,
    dir: '',
    dependsOn: '',
    pictures: [],
    ...overrides,
  };
}

const patches = (of: string, overrides: Partial<CataloguePackage> = {}) =>
  item(`${of}-patches`, { kind: 'content', dependsOn: of, ...overrides });

describe('foldPackages', () => {
  it('folds a patch pack into the plugin it names', () => {
    const units = foldPackages([item('qdelay'), patches('qdelay'), item('sirial')]);
    expect(units.map((u) => [u.lead.id, u.extras.map((e) => e.id)])).toEqual([
      ['qdelay', ['qdelay-patches']],
      ['sirial', []],
    ]);
  });

  it('keeps an add-on whose plugin the catalogue no longer lists as a row of its own', () => {
    const units = foldPackages([patches('gone')]);
    expect(units.map((u) => u.lead.id)).toEqual(['gone-patches']);
  });

  it('never folds a plugin, even one with a dependency', () => {
    const units = foldPackages([item('host'), item('child', { dependsOn: 'host' })]);
    expect(units.map((u) => u.lead.id)).toEqual(['host', 'child']);
  });

  it('finds the row for an add-on by its own id', () => {
    const units = foldPackages([item('qdelay'), patches('qdelay')]);
    expect(unitFor(units, 'qdelay-patches')?.lead.id).toBe('qdelay');
  });
});

describe('packageSections', () => {
  it('makes each subdivision a section, then the parent’s own rows', () => {
    const units = foldPackages([
      item('surge', { category: ['Effects'] }),
      item('fire', { category: ['Effects', 'Drive & distortion'] }),
      item('qdelay', { category: ['Effects', 'Delay'] }),
      item('nam', { category: ['Amps'] }),
    ]);
    expect(packageSections(units).map((s) => [s.label, s.units.map((u) => u.lead.id)])).toEqual([
      ['Drive & distortion', ['fire']],
      ['Delay', ['qdelay']],
      ['Effects', ['surge']],
      ['Amps', ['nam']],
    ]);
  });

  it('files an add-on under its plugin’s heading, whatever its own says', () => {
    const units = foldPackages([
      item('qdelay', { category: ['Effects', 'Delay'] }),
      patches('qdelay', { category: ['Patches'] }),
    ]);
    expect(packageSections(units).map((s) => s.label)).toEqual(['Delay']);
  });

  it('folds deeper levels into their second-level section', () => {
    const units = foldPackages([
      item('a', { category: ['Effects', 'Delay'] }),
      item('b', { category: ['Effects', 'Delay', 'Tape'] }),
    ]);
    const sections = packageSections(units);
    expect(sections.map((s) => [s.id, s.units.map((u) => u.lead.id)])).toEqual([
      ['effects/delay', ['a', 'b']],
    ]);
  });
});

describe('unitStatus', () => {
  const none: InstallRunState = {};

  it('offers Install for the plugin and its patches together', () => {
    const [unit] = foldPackages([item('q'), patches('q')]);
    expect(unitStatus(unit, none)).toEqual({ kind: 'install', ids: ['q', 'q-patches'] });
  });

  it('offers only the patches once the plugin is already installed', () => {
    const [unit] = foldPackages([item('q', { installed: true }), patches('q')]);
    expect(unitStatus(unit, none)).toEqual({ kind: 'install', ids: ['q-patches'] });
  });

  it('reads Update when everything is installed and something is behind', () => {
    const [unit] = foldPackages([
      item('q', { installed: true, updateAvailable: true }),
      patches('q', { installed: true }),
    ]);
    expect(unitStatus(unit, none)).toEqual({ kind: 'update', ids: ['q'] });
  });

  it('is busy while any member is in a run, and names that member', () => {
    const [unit] = foldPackages([item('q', { installed: true }), patches('q')]);
    const run: InstallRunState = {
      'q-patches': { stage: 'downloading', received: 1, total: 2 },
    };
    const status = unitStatus(unit, run);
    expect(status.kind).toBe('busy');
    expect(status.kind === 'busy' && status.item.id).toBe('q-patches');
  });

  it('is unavailable when nothing is on disk and this platform has no payload', () => {
    const [unit] = foldPackages([item('q', { available: false })]);
    expect(unitStatus(unit, none)).toEqual({ kind: 'unavailable' });
  });

  it('is installed when an add-on this platform lacks is all that is missing', () => {
    const [unit] = foldPackages([
      item('q', { installed: true }),
      patches('q', { available: false }),
    ]);
    expect(unitStatus(unit, none)).toEqual({ kind: 'installed' });
  });

  it('removes and retries the members that need it', () => {
    const [unit] = foldPackages([item('q', { installed: true }), patches('q')]);
    expect(unitInstalledIds(unit)).toEqual(['q']);
    expect(unitRetryIds(unit)).toEqual(['q-patches']);
  });
});

describe('sectionSummary', () => {
  it('counts installed rows, folding patches into their plugin', () => {
    const units = foldPackages([item('q', { installed: true }), patches('q'), item('s')]);
    const [section] = packageSections(units);
    expect(sectionSummary(section, {})).toEqual({ kind: 'count', installed: 1, total: 2 });
  });

  it('puts a download in progress ahead of everything, with its percentage', () => {
    const units = foldPackages([item('q', { installed: true, updateAvailable: true }), item('s')]);
    const [section] = packageSections(units);
    expect(sectionSummary(section, { s: { stage: 'downloading', received: 1, total: 4 } })).toEqual(
      { kind: 'busy', percent: 25 },
    );
  });

  it('flags an update waiting in the section', () => {
    const units = foldPackages([item('q', { installed: true, updateAvailable: true })]);
    const [section] = packageSections(units);
    expect(sectionSummary(section, {})).toEqual({ kind: 'update' });
  });
});

describe('sectionIcon', () => {
  it('matches the catalogue’s headings by word', () => {
    expect(sectionIcon('Drive & distortion')).toBe('drive');
    expect(sectionIcon('Filters & dynamics')).toBe('filter');
    expect(sectionIcon('Cabs & IRs')).toBe('cab');
    expect(sectionIcon('Amps')).toBe('amp');
    expect(sectionIcon('Effects')).toBe('other');
  });
});
